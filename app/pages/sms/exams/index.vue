<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-exams' })

const { s, dateLocale } = useSmsLocale()

const requestFetch = useRequestFetch()
const ssrUser = useAuth().user
const ssrRoute = useRoute()

interface ExamRow {
  id: number
  name: string
  examType: string
  examDate: string
  fullScore: number
  status: string
  classId: number
  className: string | null
  subjectId: number | null
  subjectName: string | null
  termId: number | null
  termName: string | null
}

interface SessionRow {
  id: number
  examId: number
  examName: string | null
  examDate: string
  classId: number
  className: string | null
  subjectName: string | null
  room: string
  startsAt: string
  endsAt: string
  invigilatorUserId: number
  invigilatorName: string | null
  assistantInvigilatorUserId: number | null
  assistantInvigilatorName: string | null
  status: string
}

interface ClassRow { id: number, name: string }
interface SubjectRow { id: number, code: string, name: string }
interface TermRow { id: number, name: string, startDate: string, endDate: string }
interface TeacherRow { userId: number, name: string | null }

const EXAM_TYPES = computed(() => ([
  { label: s('平时'), value: 'regular' },
  { label: s('期中'), value: 'midterm' },
  { label: s('期末'), value: 'final' },
  { label: s('小测'), value: 'quiz' },
  { label: s('其他'), value: 'other' }
]))
const EXAM_STATUS_LABELS = computed<Record<string, string>>(() => ({
  draft: s('草稿'),
  published: s('已发布'),
  closed: s('已归档')
}))
const CONFLICT_LABELS = computed<Record<string, string>>(() => ({
  exam: s('同一考试时段'),
  room: s('考场时段'),
  invigilator: s('监考教师时段')
}))

useHead(() => ({ title: s('SMS 考试编排') }))

const terms = ref<TermRow[]>([])
const classes = ref<ClassRow[]>([])
const subjects = ref<SubjectRow[]>([])
const teachers = ref<TeacherRow[]>([])

const termId = ref('')
const classId = ref('')
const status = ref('')
const exams = ref<ExamRow[]>([])
const sessions = ref<SessionRow[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const message = ref('')

const examForm = reactive({
  name: '',
  classId: '',
  subjectId: '',
  termId: '',
  examType: 'regular',
  examDate: '',
  fullScore: '100'
})

const sessionForm = reactive({
  examId: '',
  room: '',
  startsAt: '',
  endsAt: '',
  invigilatorUserId: '',
  assistantInvigilatorUserId: ''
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
const examOptions = computed(() => exams.value.map(exam => ({
  label: `${exam.examDate} · ${exam.className ?? ''} ${exam.name}`.trim(),
  value: String(exam.id)
})))

function localDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(dateLocale.value, { hour12: false, timeZone: 'Asia/Shanghai' })
}

function toIso(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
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
  if (termRows.length > 0 && !termId.value) {
    termId.value = String(termRows[termRows.length - 1]!.id)
  }
  if (!examForm.examDate) examForm.examDate = localDate()
}

async function loadExams(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    exams.value = await requestFetch<ExamRow[]>('/api/modules/sms/exams', {
      query: {
        termId: termId.value || undefined,
        classId: classId.value || undefined,
        status: status.value || undefined,
        limit: 200
      }
    })
  } catch (value) {
    error.value = errorText(value)
    exams.value = []
  } finally {
    loading.value = false
  }
}

async function loadSessions(): Promise<void> {
  try {
    sessions.value = await requestFetch<SessionRow[]>('/api/modules/sms/exams/sessions', {
      query: {
        classId: classId.value || undefined,
        status: 'scheduled',
        limit: 200
      }
    })
  } catch {
    sessions.value = []
  }
}

async function createExam(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!examForm.name.trim()) {
    error.value = s('请填写考试名称')
    return
  }
  if (!examForm.classId) {
    error.value = s('请选择班级')
    return
  }
  saving.value = true
  try {
    await requestFetch('/api/modules/sms/exams', {
      method: 'POST',
      body: {
        name: examForm.name.trim(),
        classId: Number(examForm.classId),
        subjectId: examForm.subjectId ? Number(examForm.subjectId) : undefined,
        termId: (examForm.termId || termId.value) ? Number(examForm.termId || termId.value) : undefined,
        examType: examForm.examType,
        examDate: examForm.examDate,
        fullScore: Number(examForm.fullScore) || 100
      }
    })
    message.value = s('考试已创建，可继续登记考场与监考')
    examForm.name = ''
    await loadExams()
  } catch (value) {
    error.value = errorText(value)
  } finally {
    saving.value = false
  }
}

async function createSession(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!sessionForm.examId) {
    error.value = s('请选择考试')
    return
  }
  if (!sessionForm.room.trim()) {
    error.value = s('请填写考场')
    return
  }
  const startsAt = toIso(sessionForm.startsAt)
  const endsAt = toIso(sessionForm.endsAt)
  if (!startsAt || !endsAt) {
    error.value = s('请填写完整的开始与结束时间')
    return
  }
  if (!sessionForm.invigilatorUserId) {
    error.value = s('请选择主监考教师')
    return
  }
  saving.value = true
  try {
    await requestFetch('/api/modules/sms/exams/sessions', {
      method: 'POST',
      body: {
        examId: Number(sessionForm.examId),
        room: sessionForm.room.trim(),
        startsAt,
        endsAt,
        invigilatorUserId: Number(sessionForm.invigilatorUserId),
        assistantInvigilatorUserId: sessionForm.assistantInvigilatorUserId
          ? Number(sessionForm.assistantInvigilatorUserId)
          : undefined
      }
    })
    message.value = s('考场与监考已登记')
    sessionForm.room = ''
    await loadSessions()
  } catch (value) {
    error.value = errorText(value)
  } finally {
    saving.value = false
  }
}

async function cancelSession(row: SessionRow): Promise<void> {
  error.value = ''
  message.value = ''
  try {
    await requestFetch('/api/modules/sms/exams/sessions/cancel', {
      method: 'POST',
      body: { sessionId: row.id }
    })
    message.value = s('已取消该场次')
    await loadSessions()
  } catch (value) {
    error.value = errorText(value)
  }
}

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:exams/index:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}`,
  async () => {
    await loadOptions()
    await Promise.all([loadExams(), loadSessions()])
    return {
      terms: terms.value,
      classes: classes.value,
      subjects: subjects.value,
      teachers: teachers.value,
      termId: termId.value,
      exams: exams.value,
      sessions: sessions.value,
      error: error.value,
      examDate: examForm.examDate
    }
  }
)
if (initialState.value) {
  terms.value = initialState.value.terms
  classes.value = initialState.value.classes
  subjects.value = initialState.value.subjects
  teachers.value = initialState.value.teachers
  termId.value = initialState.value.termId
  exams.value = initialState.value.exams
  sessions.value = initialState.value.sessions
  error.value = initialState.value.error
  examForm.examDate = initialState.value.examDate
}

watch([termId, classId, status], () => {
  void loadExams()
  void loadSessions()
})
watch(() => sessionForm.examId, () => {
  const exam = exams.value.find(item => String(item.id) === sessionForm.examId)
  if (!exam) return
  sessionForm.startsAt = `${exam.examDate}T09:00`
  sessionForm.endsAt = `${exam.examDate}T11:00`
})
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-6xl space-y-4">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('考试编排') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('维护考试、考场与监考教师；同一考场或监考教师在重叠时段会被拒绝。') }}
          </p>
        </div>
        <UButton
          size="xs"
          variant="ghost"
          icon="i-lucide-refresh-cw"
          :loading="loading"
          @click="loadExams()"
        >
          {{ s('刷新') }}
        </UButton>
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
              :model-value="termId || '__all__'"
              :items="[{ label: s('全部学期'), value: '__all__' }, ...termOptions]"
              value-key="value"
              @update:model-value="termId = $event === '__all__' ? '' : String($event)"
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
                { label: s('已发布'), value: 'published' },
                { label: s('已归档'), value: 'closed' }
              ]"
              value-key="value"
              @update:model-value="status = $event === '__all__' ? '' : String($event)"
            />
          </label>
        </div>
      </section>

      <section class="space-y-2">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('考试列表') }}
        </h2>
        <div
          v-if="loading && exams.length === 0"
          class="space-y-2"
        >
          <div
            v-for="index in 4"
            :key="index"
            class="h-12 animate-pulse rounded-lg border border-default bg-elevated/60"
          />
        </div>
        <p
          v-else-if="exams.length === 0"
          class="rounded-xl border border-default bg-default p-6 text-center text-sm text-muted"
        >
          {{ s('当前筛选条件下暂无考试') }}
        </p>
        <div
          v-else
          class="overflow-x-auto rounded-xl border border-default"
        >
          <DashboardBusinessTable
            :items="exams"
            :fields="[{ key: 'name', label: s('考试'), type: 'text' }, { key: 'className', label: s('班级 / 科目'), type: 'text' }, { key: 'examDate', label: s('日期'), type: 'text' }, { key: 'examType', label: s('类型'), type: 'text' }, { key: 'fullScore', label: s('满分'), type: 'number' }, { key: 'status', label: s('状态'), type: 'text' }]"
          >
            <template #table-name="{ item: exam }">
              <div class="px-3 py-2">
                <p class="text-highlighted">
                  {{ exam.name }}
                </p>
                <p class="text-xs text-muted">
                  {{ exam.termName ?? s('未关联学期') }}
                </p>
              </div>
            </template>
            <template #table-className="{ item: exam }">
              <div class="px-3 py-2 text-toned">
                {{ exam.className ?? `#${exam.classId}` }}
                <span v-if="exam.subjectName"> · {{ exam.subjectName }}</span>
              </div>
            </template>
            <template #table-examDate="{ item: exam }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ exam.examDate }}
              </div>
            </template>
            <template #table-examType="{ item: exam }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ EXAM_TYPES.find(item => item.value === exam.examType)?.label ?? exam.examType }}
              </div>
            </template>
            <template #table-fullScore="{ item: exam }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ exam.fullScore }}
              </div>
            </template>
            <template #table-status="{ item: exam }">
              <div class="px-3 py-2">
                <UBadge
                  :color="exam.status === 'published' ? 'success' : exam.status === 'closed' ? 'neutral' : 'warning'"
                  variant="soft"
                  size="sm"
                >
                  {{ EXAM_STATUS_LABELS[exam.status] ?? exam.status }}
                </UBadge>
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('新建考试') }}
        </h2>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('名称 *') }}</span>
            <UInput
              v-model="examForm.name"
              :placeholder="s('例如 2026 春季期中考试')"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('班级 *') }}</span>
            <USelect
              v-model="examForm.classId"
              :items="classOptions"
              value-key="value"
              :placeholder="s('选择班级')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('科目') }}</span>
            <USelect
              v-model="examForm.subjectId"
              :items="subjectOptions"
              value-key="value"
              :placeholder="s('选择科目')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('学期') }}</span>
            <USelect
              :model-value="examForm.termId || '__all__'"
              :items="[{ label: s('沿用当前筛选学期'), value: '__all__' }, ...termOptions]"
              value-key="value"
              @update:model-value="examForm.termId = $event === '__all__' ? '' : String($event)"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('类型') }}</span>
            <USelect
              v-model="examForm.examType"
              :items="EXAM_TYPES"
              value-key="value"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('考试日期 *') }}</span>
            <UInput
              v-model="examForm.examDate"
              type="date"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('满分') }}</span>
            <UInput
              v-model="examForm.fullScore"
              type="number"
              min="1"
              class="w-full"
            />
          </label>
          <div class="flex items-end">
            <UButton
              class="w-full"
              :loading="saving"
              icon="i-lucide-plus"
              @click="createExam()"
            >
              {{ s('创建考试') }}
            </UButton>
          </div>
        </div>
      </section>

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('考场与监考') }}
        </h2>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('考试 *') }}</span>
            <USelect
              v-model="sessionForm.examId"
              :items="examOptions"
              value-key="value"
              :placeholder="s('选择考试')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('考场 *') }}</span>
            <UInput
              v-model="sessionForm.room"
              :placeholder="s('例如 A101')"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('开始时间 *') }}</span>
            <UInput
              v-model="sessionForm.startsAt"
              type="datetime-local"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('结束时间 *') }}</span>
            <UInput
              v-model="sessionForm.endsAt"
              type="datetime-local"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('主监考 *') }}</span>
            <USelect
              v-model="sessionForm.invigilatorUserId"
              :items="teacherOptions"
              value-key="value"
              :placeholder="s('选择教师')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('辅助监考') }}</span>
            <USelect
              v-model="sessionForm.assistantInvigilatorUserId"
              :items="teacherOptions"
              value-key="value"
              :placeholder="s('可选')"
            />
          </label>
          <div class="flex items-end sm:col-span-2">
            <UButton
              class="w-full sm:w-auto"
              :loading="saving"
              icon="i-lucide-calendar-plus"
              @click="createSession()"
            >
              {{ s('登记场次') }}
            </UButton>
          </div>
        </div>

        <div
          v-if="sessions.length === 0"
          class="rounded-lg border border-dashed border-default px-3 py-4 text-center text-xs text-muted"
        >
          {{ s('暂无待执行的考试场次') }}
        </div>
        <div
          v-else
          class="overflow-x-auto rounded-lg border border-default"
        >
          <DashboardBusinessTable
            :items="sessions"
            :fields="[{ key: 'startsAt', label: s('时间'), type: 'text' }, { key: 'examName', label: s('考试'), type: 'text' }, { key: 'room', label: s('考场'), type: 'text' }, { key: 'invigilatorName', label: s('监考'), type: 'text' }]"
          >
            <template #table-startsAt="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                <p>{{ formatTime(row.startsAt) }}</p>
                <p class="text-muted">
                  {{ s('至') }} {{ formatTime(row.endsAt) }}
                </p>
              </div>
            </template>
            <template #table-examName="{ item: row }">
              <div class="px-3 py-2">
                <p class="text-highlighted">
                  {{ row.examName ?? `#${row.examId}` }}
                </p>
                <p class="text-xs text-muted">
                  {{ row.className ?? `#${row.classId}` }}
                  <span v-if="row.subjectName"> · {{ row.subjectName }}</span>
                </p>
              </div>
            </template>
            <template #table-room="{ item: row }">
              <div class="px-3 py-2 text-toned">
                {{ row.room }}
              </div>
            </template>
            <template #table-invigilatorName="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                <p>{{ row.invigilatorName ?? `#${row.invigilatorUserId}` }}</p>
                <p
                  v-if="row.assistantInvigilatorName"
                  class="text-muted"
                >
                  {{ s('辅助：') }}{{ row.assistantInvigilatorName }}
                </p>
              </div>
            </template>
            <template #table-actions="{ item: row }">
              <div class="px-3 py-2">
                <UButton
                  size="xs"
                  color="error"
                  variant="ghost"
                  icon="i-lucide-x"
                  @click="cancelSession(row)"
                >
                  {{ s('取消') }}
                </UButton>
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>
    </div>
  </div>
</template>
