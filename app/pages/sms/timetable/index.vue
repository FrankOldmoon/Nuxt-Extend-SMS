<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-timetable' })

const { s } = useSmsLocale()
const localePath = useLocalePath()

const requestFetch = useRequestFetch()
const ssrUser = useAuth().user
const ssrRoute = useRoute()

interface EntryRow {
  id: number
  termId: number | null
  termName: string | null
  classId: number
  className: string | null
  subjectId: number | null
  subjectName: string | null
  teacherUserId: number | null
  teacherName: string | null
  weekday: number
  periodNo: number
  room: string | null
  status: string
}

interface SubstitutionRow {
  id: number
  entryId: number
  date: string
  type: string
  classId: number
  className: string | null
  subjectName: string | null
  weekday: number
  periodNo: number
  teacherName: string | null
  substituteUserId: number | null
  substituteName: string | null
  room: string | null
  reason: string | null
  createdAt: string
}

interface ClassRow { id: number, name: string }
interface SubjectRow { id: number, code: string, name: string }
interface TermRow { id: number, name: string, startDate: string, endDate: string }
interface TeacherRow { userId: number, name: string | null }

const WEEKDAYS = computed(() => ([s('周一'), s('周二'), s('周三'), s('周四'), s('周五'), s('周六'), s('周日')]))
const CONFLICT_LABELS = computed<Record<string, string>>(() => ({
  class: s('班级时段'),
  teacher: s('教师时段'),
  room: s('教室时段'),
  duplicate: s('重复登记')
}))

useHead(() => ({ title: s('SMS 课表编排') }))

const terms = ref<TermRow[]>([])
const classes = ref<ClassRow[]>([])
const subjects = ref<SubjectRow[]>([])
const teachers = ref<TeacherRow[]>([])

const termId = ref('')
const classId = ref('')
const status = ref('')
const { selectedId: childId, ready: childrenReady } = useSmsChildren()
const entries = ref<EntryRow[]>([])
const substitutions = ref<SubstitutionRow[]>([])
const loading = ref(false)
const saving = ref(false)
const publishing = ref(false)
const error = ref('')
const message = ref('')

const form = reactive({
  termId: '',
  classId: '',
  subjectId: '',
  teacherUserId: '',
  weekday: '1',
  periodNo: '1',
  room: ''
})

const sub = reactive({
  entryId: '',
  date: '',
  type: 'substitute',
  substituteUserId: '',
  room: '',
  reason: ''
})

const termOptions = computed(() => terms.value.map(term => ({
  label: `${term.name}（${term.startDate} ~ ${term.endDate}）`,
  value: String(term.id)
})))
const classOptions = computed(() => classes.value.map(item => ({ label: item.name, value: String(item.id) })))
const subjectOptions = computed(() => subjects.value.map(item => ({ label: `${item.name}（${item.code}）`, value: String(item.id) })))
const teacherOptions = computed(() => teachers.value.map(item => ({
  label: item.name ?? s('用户 #{p0}', { p0: item.userId }),
  value: String(item.userId)
})))
const weekdayOptions = computed(() => (WEEKDAYS.value.map((label, index) => ({ label, value: String(index + 1) }))))
const periodOptions = computed(() => Array.from({ length: 12 }, (_, index) => ({ label: s('第 {p0} 节', { p0: index + 1 }), value: String(index + 1) })))
const typeOptions = computed(() => ([
  { label: s('代课'), value: 'substitute' },
  { label: s('调课'), value: 'reschedule' }
]))

const entryOptions = computed(() => entries.value.map(entry => ({
  label: s('{p0} 第{p1}节 · {p2} {p3}', { p0: WEEKDAYS.value[entry.weekday - 1], p1: entry.periodNo, p2: entry.className ?? s('未命名班级'), p3: entry.subjectName ?? '' }).trim(),
  value: String(entry.id)
})))

const periodRows = computed(() => {
  const used = entries.value.map(entry => entry.periodNo)
  const max = Math.min(12, Math.max(8, ...used))
  return Array.from({ length: max }, (_, index) => index + 1)
})

function localDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

/** 取下一次该星期的日期，作为代课默认生效日。 */
function nextDateForWeekday(weekday: number): string {
  const schoolDate = new Date(`${localDate()}T00:00:00Z`)
  const current = schoolDate.getUTCDay() === 0 ? 7 : schoolDate.getUTCDay()
  const diff = (weekday - current + 7) % 7
  schoolDate.setUTCDate(schoolDate.getUTCDate() + diff)
  return schoolDate.toISOString().slice(0, 10)
}

function cellEntries(weekday: number, period: number): EntryRow[] {
  return entries.value.filter(entry => entry.weekday === weekday && entry.periodNo === period)
}

function errorText(value: unknown): string {
  let raw = ''
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') raw = data.message
    else {
      const direct = (value as { message?: unknown }).message
      if (typeof direct === 'string') raw = direct
    }
  }
  if (!raw) return s('操作失败，请稍后重试')
  const conflict = /conflict: (.+)$/.exec(raw)
  if (conflict?.[1]) {
    return s('冲突：{p0}', { p0: conflict[1].split(',').map(item => CONFLICT_LABELS.value[item.trim()] ?? item.trim()).join('、') })
  }
  return raw
}

async function loadOptions(): Promise<void> {
  const [termRows, classRows, subjectRows, teacherPage] = await Promise.all([
    requestFetch<TermRow[]>('/api/modules/sms/terms', { query: { limit: 100 } }).catch(() => []),
    requestFetch<ClassRow[]>('/api/modules/sms/classes', { query: { limit: 200 } }).catch(() => []),
    requestFetch<SubjectRow[]>('/api/modules/sms/subjects', { query: { limit: 200 } }).catch(() => []),
    requestFetch<{ items: TeacherRow[] }>('/api/dashboard/data/teachers', { query: { pageSize: 100 } }).catch(() => ({ items: [] }))
  ])
  terms.value = termRows
  classes.value = classRows
  subjects.value = subjectRows
  teachers.value = Array.isArray(teacherPage.items) ? teacherPage.items : []
  if (!termId.value && termRows.length > 0) {
    termId.value = String(termRows[termRows.length - 1]!.id)
    form.termId = termId.value
  }
}

async function loadEntries(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    entries.value = await requestFetch<EntryRow[]>('/api/modules/sms/timetable', {
      query: {
        termId: termId.value || undefined,
        classId: classId.value || undefined,
        studentId: childId.value ?? undefined,
        status: status.value || undefined,
        limit: 400
      }
    })
  } catch (value) {
    error.value = errorText(value)
    entries.value = []
  } finally {
    loading.value = false
  }
}

async function loadSubstitutions(): Promise<void> {
  try {
    substitutions.value = await requestFetch<SubstitutionRow[]>('/api/modules/sms/timetable/substitutions', {
      query: {
        classId: classId.value || undefined,
        limit: 100
      }
    })
  } catch {
    substitutions.value = []
  }
}

async function addEntry(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!form.classId) {
    error.value = s('请选择班级')
    return
  }
  saving.value = true
  try {
    await requestFetch('/api/modules/sms/timetable', {
      method: 'POST',
      body: {
        termId: form.termId ? Number(form.termId) : undefined,
        classId: Number(form.classId),
        subjectId: form.subjectId ? Number(form.subjectId) : undefined,
        teacherUserId: form.teacherUserId ? Number(form.teacherUserId) : undefined,
        weekday: Number(form.weekday),
        periodNo: Number(form.periodNo),
        room: form.room.trim() || undefined
      }
    })
    message.value = s('已新增课表条目；发布后学生与家长可见。')
    await loadEntries()
    await loadSubstitutions()
  } catch (value) {
    error.value = errorText(value)
  } finally {
    saving.value = false
  }
}

async function publish(): Promise<void> {
  error.value = ''
  message.value = ''
  publishing.value = true
  try {
    const result = await requestFetch<{ published: number }>('/api/modules/sms/timetable/publish', {
      method: 'POST',
      body: {
        termId: termId.value ? Number(termId.value) : undefined,
        classId: classId.value ? Number(classId.value) : undefined
      }
    })
    message.value = s('已发布 {p0} 条课表', { p0: result.published })
    await loadEntries()
  } catch (value) {
    error.value = errorText(value)
  } finally {
    publishing.value = false
  }
}

async function createSubstitution(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!sub.entryId) {
    error.value = s('请选择要调整的课表条目')
    return
  }
  if (!sub.date) {
    error.value = s('请选择生效日期')
    return
  }
  if (sub.type === 'substitute' && !sub.substituteUserId) {
    error.value = s('代课必须选择代课教师')
    return
  }
  saving.value = true
  try {
    await requestFetch('/api/modules/sms/timetable/substitutions', {
      method: 'POST',
      body: {
        entryId: Number(sub.entryId),
        date: sub.date,
        type: sub.type,
        substituteUserId: sub.substituteUserId ? Number(sub.substituteUserId) : undefined,
        room: sub.room.trim() || undefined,
        reason: sub.reason.trim() || undefined
      }
    })
    message.value = s('已登记调课/代课记录')
    sub.room = ''
    sub.reason = ''
    await loadSubstitutions()
  } catch (value) {
    error.value = errorText(value)
  } finally {
    saving.value = false
  }
}

await childrenReady

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:timetable/index:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}:${childId.value ?? 'all'}`,
  async () => {
    await loadOptions()
    if (!sub.date) sub.date = localDate()
    await Promise.all([loadEntries(), loadSubstitutions()])
    return {
      terms: terms.value,
      classes: classes.value,
      subjects: subjects.value,
      teachers: teachers.value,
      termId: termId.value,
      entries: entries.value,
      substitutions: substitutions.value,
      error: error.value,
      formTermId: form.termId,
      subDate: sub.date
    }
  }
)
if (initialState.value) {
  terms.value = initialState.value.terms
  classes.value = initialState.value.classes
  subjects.value = initialState.value.subjects
  teachers.value = initialState.value.teachers
  termId.value = initialState.value.termId
  entries.value = initialState.value.entries
  substitutions.value = initialState.value.substitutions
  error.value = initialState.value.error
  form.termId = initialState.value.formTermId
  sub.date = initialState.value.subDate
}

watch([termId, classId, status], () => {
  void loadEntries()
  void loadSubstitutions()
})
watch(childId, () => void loadEntries())
watch(() => sub.entryId, () => {
  const entry = entries.value.find(item => String(item.id) === sub.entryId)
  if (entry) sub.date = nextDateForWeekday(entry.weekday)
})
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-6xl space-y-4">
      <NuxtLink :to="localePath('/sms/timetables')" class="text-primary underline">{{ s('课程表') }}</NuxtLink>
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('课表编排') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('同一学期内自动校验班级、教师、教室时间冲突；草案发布后学生与家长可见。') }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <UButton
            size="xs"
            variant="ghost"
            icon="i-lucide-refresh-cw"
            :loading="loading"
            @click="loadEntries()"
          >
            {{ s('刷新') }}
          </UButton>
          <UButton
            size="xs"
            icon="i-lucide-upload"
            :loading="publishing"
            @click="publish()"
          >
            {{ s('发布课表') }}
          </UButton>
        </div>
      </header>

      <p
        v-if="error"
        class="rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
      >
        {{ error }}
      </p>
      <p
        v-if="message"
        class="rounded-lg border border-success/40 bg-success/10 p-3 text-xs text-success"
      >
        {{ message }}
      </p>

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('学期') }}</span>
            <USelect
              v-model="termId"
              :items="termOptions"
              value-key="value"
              :placeholder="s('选择学期')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('班级') }}</span>
            <USelect
              :model-value="classId || '__all__'"
              :items="[{ label: s('全部可见班级'), value: '__all__' }, ...classOptions]"
              value-key="value"
              @update:model-value="classId = $event === '__all__' ? '' : String($event)"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('状态') }}</span>
            <USelect
              :model-value="status || '__all__'"
              :items="[
                { label: s('全部状态'), value: '__all__' },
                { label: s('草稿'), value: 'draft' },
                { label: s('已发布'), value: 'published' }
              ]"
              value-key="value"
              @update:model-value="status = $event === '__all__' ? '' : String($event)"
            />
          </label>
        </div>
        <SmsChildSwitcher v-model="childId" />
      </section>

      <section class="space-y-2">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('周课表') }}
        </h2>
        <div
          v-if="loading && entries.length === 0"
          class="space-y-2"
        >
          <div
            v-for="index in 4"
            :key="index"
            class="h-14 animate-pulse rounded-lg border border-default bg-elevated/60"
          />
        </div>
        <p
          v-else-if="entries.length === 0"
          class="rounded-xl border border-default bg-default p-6 text-center text-sm text-muted"
        >
          {{ s('当前筛选条件下暂无课表') }}
        </p>
        <div
          v-else
          class="overflow-x-auto rounded-xl border border-default"
        >
          <table class="w-full min-w-[720px] text-left text-xs">
            <thead class="bg-elevated/50 text-muted">
              <tr>
                <th class="w-16 px-2 py-2 font-medium">
                  {{ s('节次') }}
                </th>
                <th
                  v-for="label in WEEKDAYS"
                  :key="label"
                  class="px-2 py-2 font-medium"
                >
                  {{ label }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="period in periodRows"
                :key="period"
                class="border-t border-default align-top"
              >
                <td class="px-2 py-2 text-muted">
                  {{ s('第 {p0} 节', { p0: period }) }}
                </td>
                <td
                  v-for="weekday in 7"
                  :key="`${weekday}-${period}`"
                  class="min-w-[96px] px-2 py-2"
                >
                  <div
                    v-for="entry in cellEntries(weekday, period)"
                    :key="entry.id"
                    class="rounded-md border px-2 py-1"
                    :class="entry.status === 'published' ? 'border-success/30 bg-success/5' : 'border-default bg-elevated/40'"
                  >
                    <p class="truncate font-medium text-highlighted">
                      {{ entry.subjectName ?? entry.className ?? s('未命名课程') }}
                    </p>
                    <p class="truncate text-[11px] text-muted">
                      {{ entry.className ?? s('未分班') }}
                      <span v-if="entry.teacherName"> · {{ entry.teacherName }}</span>
                      <span v-if="entry.room"> · {{ entry.room }}</span>
                    </p>
                  </div>
                  <span
                    v-if="cellEntries(weekday, period).length === 0"
                    class="text-[11px] text-muted/60"
                  >—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('新增课表条目') }}
        </h2>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('学期') }}</span>
            <USelect
              v-model="form.termId"
              :items="termOptions"
              value-key="value"
              :placeholder="s('选择学期')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('班级 *') }}</span>
            <USelect
              v-model="form.classId"
              :items="classOptions"
              value-key="value"
              :placeholder="s('选择班级')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('科目') }}</span>
            <USelect
              v-model="form.subjectId"
              :items="subjectOptions"
              value-key="value"
              :placeholder="s('选择科目')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('任课教师') }}</span>
            <USelect
              v-model="form.teacherUserId"
              :items="teacherOptions"
              value-key="value"
              :placeholder="s('选择教师')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('星期') }}</span>
            <USelect
              v-model="form.weekday"
              :items="weekdayOptions"
              value-key="value"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('节次') }}</span>
            <USelect
              v-model="form.periodNo"
              :items="periodOptions"
              value-key="value"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('教室') }}</span>
            <UInput
              v-model="form.room"
              :placeholder="s('例如 A101')"
              class="w-full"
            />
          </label>
          <div class="flex items-end">
            <UButton
              class="w-full"
              :loading="saving"
              icon="i-lucide-plus"
              @click="addEntry()"
            >
              {{ s('新增课程') }}
            </UButton>
          </div>
        </div>
      </section>

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-medium text-highlighted">
            {{ s('调课 / 代课登记') }}
          </h2>
          <span class="text-xs text-muted">
            {{ s('冲突校验：同一时段代课教师不可重复') }}
          </span>
        </div>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('课表条目 *') }}</span>
            <USelect
              v-model="sub.entryId"
              :items="entryOptions"
              value-key="value"
              :placeholder="s('选择课程')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('生效日期 *') }}</span>
            <UInput
              v-model="sub.date"
              type="date"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('类型') }}</span>
            <USelect
              v-model="sub.type"
              :items="typeOptions"
              value-key="value"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('代课教师') }}</span>
            <USelect
              v-model="sub.substituteUserId"
              :items="teacherOptions"
              value-key="value"
              :placeholder="s('选择代课教师')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('调整教室') }}</span>
            <UInput
              v-model="sub.room"
              :placeholder="s('留空沿用原教室')"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted sm:col-span-2">
            <span>{{ s('原因') }}</span>
            <UInput
              v-model="sub.reason"
              :placeholder="s('例如 教师公出')"
              class="w-full"
            />
          </label>
          <div class="flex items-end">
            <UButton
              class="w-full"
              :loading="saving"
              icon="i-lucide-calendar-clock"
              @click="createSubstitution()"
            >
              {{ s('登记') }}
            </UButton>
          </div>
        </div>

        <div
          v-if="substitutions.length === 0"
          class="rounded-lg border border-dashed border-default px-3 py-4 text-center text-xs text-muted"
        >
          {{ s('暂无调课/代课记录') }}
        </div>
        <div
          v-else
          class="overflow-x-auto rounded-lg border border-default"
        >
          <DashboardBusinessTable
            :items="substitutions"
            :fields="[{ key: 'date', label: s('日期'), type: 'text' }, { key: 'className', label: s('课程'), type: 'text' }, { key: 'type', label: s('类型'), type: 'text' }, { key: 'teacherName', label: s('原教师'), type: 'text' }, { key: 'substituteName', label: s('代课教师'), type: 'text' }, { key: 'room', label: s('教室'), type: 'text' }, { key: 'reason', label: s('原因'), type: 'text' }]"
          >
            <template #table-date="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.date }}
              </div>
            </template>
            <template #table-className="{ item: row }">
              <div class="px-3 py-2">
                <p class="text-highlighted">
                  {{ row.className ?? `#${row.classId}` }} · {{ row.subjectName ?? s('未命名课程') }}
                </p>
                <p class="text-xs text-muted">
                  {{ WEEKDAYS[row.weekday - 1] }} {{ s('第 {p0} 节', { p0: row.periodNo }) }}
                </p>
              </div>
            </template>
            <template #table-type="{ item: row }">
              <div class="px-3 py-2">
                <UBadge
                  :color="row.type === 'substitute' ? 'primary' : 'warning'"
                  variant="soft"
                  size="sm"
                >
                  {{ row.type === 'substitute' ? s('代课') : s('调课') }}
                </UBadge>
              </div>
            </template>
            <template #table-teacherName="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.teacherName ?? '—' }}
              </div>
            </template>
            <template #table-substituteName="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.substituteName ?? '—' }}
              </div>
            </template>
            <template #table-room="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.room ?? s('沿用原教室') }}
              </div>
            </template>
            <template #table-reason="{ item: row }">
              <div class="max-w-[180px] px-3 py-2 text-xs text-muted">
                <span class="line-clamp-2">{{ row.reason ?? '—' }}</span>
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>
    </div>
  </div>
</template>
