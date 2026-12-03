<script setup lang="ts">
import { createCrudMutation, isCrudOutcomeUnknown } from '~/utils/crudMutation'
import type { SmsRecordField } from '../../composables/useSmsRecord'
/**
 * Chat component `sms.attendance-roster`.
 *
 * Loads a class roster from the module API and lets permitted users mark the
 * whole class in one batch. The model only supplies class/date/session; rows
 * always come from the server.
 */
type Session = 'full_day' | 'morning' | 'afternoon' | 'period'
type Status = 'present' | 'late' | 'absent' | 'excused' | 'leave'

interface RosterRow {
  studentId: number
  studentName: string
  studentNo: string
  recordId: number | null
  status: string | null
  remark: string | null
}

interface RosterResponse {
  classId: number
  className: string
  date: string
  session: Session
  rows: RosterRow[]
}

const props = defineProps<{
  classId?: number
  date?: string
  session?: Session
}>()

const { can } = useSmsPermission()
const requestFetch = useRequestFetch()
const { s } = useSmsLocale()
const canEdit = computed(() => can('attendance', 'update'))
const canViewStudent = computed(() => can('students', 'read'))
const canEditStudent = computed(() => can('students', 'update'))
const studentsOpen = ref(false)
const initialStudentEdit = ref(false)
const studentFields = computed<SmsRecordField[]>(() => [
  { key: 'name', label: s('姓名'), required: true },
  { key: 'englishName', label: s('英文姓名') },
  { key: 'preferredName', label: s('常用姓名') },
  { key: 'studentNo', label: s('学号'), required: true },
  { key: 'classId', label: s('班级 ID'), type: 'number', editable: false }
])

const STATUS_OPTIONS: Array<{ value: Status, label: string }> = [
  { value: 'present', label: '出勤' },
  { value: 'late', label: '迟到' },
  { value: 'absent', label: '缺勤' },
  { value: 'excused', label: '准假' },
  { value: 'leave', label: '请假' }
]
const SESSION_OPTIONS: Array<{ value: Session, label: string }> = [
  { value: 'full_day', label: '全天' },
  { value: 'morning', label: '上午' },
  { value: 'afternoon', label: '下午' },
  { value: 'period', label: '按节次' }
]

const saving = ref(false)
const savedCounts = ref<{ created: number, corrected: number } | null>(null)
const verification = ref('')
const notice = computed(() => savedCounts.value ? s('已保存：新增 {created} 条，更正 {corrected} 条', savedCounts.value) : s(verification.value))
const actionError = ref('')
const roster = ref<RosterResponse | null>(null)
const classId = ref<number | undefined>(props.classId)
const today = useState('sms:today', () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date()))
const date = ref<string>(props.date ?? today.value)
const session = ref<Session>(props.session ?? 'full_day')
const drafts = ref<Record<number, Status>>({})
const classes = ref<Array<{ id: number, name: string }>>([])
const studentRecord = useChatRecord({
  table: 'students',
  fallbackError: '加载学生详情失败',
  onSaved: (item, id) => {
    if (!item) {
      if (roster.value) roster.value.rows = roster.value.rows.filter(student => student.studentId !== id)
      return
    }
    const row = roster.value?.rows.find(student => student.studentId === id)
    if (row) {
      row.studentName = String(item.name ?? '')
      row.studentNo = String(item.studentNo ?? '')
    }
  }
})

function openStudent(id: number, edit = false): void {
  if (!canViewStudent.value || (edit && !canAct.value)) return
  initialStudentEdit.value = edit && canEditStudent.value
  void studentRecord.open(id)
}

function statusOf(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined
  const response = (value as { response?: { status?: unknown } }).response
  return typeof response?.status === 'number' ? response.status : undefined
}

function errorMessage(value: unknown): string {
  if (statusOf(value) === 403) return '没有权限操作考勤，请在 Apps 中确认角色权限。'
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const message = (value as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return '加载考勤名单失败'
}

const rosterQuery = () => ({ classId: classId.value, date: date.value, session: session.value })
function fetchRoster(query = rosterQuery(), signal?: AbortSignal) {
  return requestFetch<RosterResponse>('/api/modules/sms/attendance/roster', {
    query, signal
  })
}

function applyRoster(data: RosterResponse | null | undefined) {
  roster.value = data ?? null
  const next: Record<number, Status> = {}
  for (const row of data?.rows ?? []) {
    if (row.status) next[row.studentId] = row.status as Status
  }
  drafts.value = next
}

async function fetchClasses(): Promise<Array<{ id: number, name: string }>> {
  if (!canEdit.value) return []
  try {
    const response = await requestFetch<{ items: Array<{ id: number, name: string }> }>('/api/dashboard/data/classes', {
      query: { pageSize: 100 }
    })
    return (response.items ?? []).map(item => ({ id: Number(item.id), name: String(item.name) }))
  } catch {
    // Keep the current class; the selector simply stays empty.
    return []
  }
}

const initialRoster = useSmsCardData('attendance-roster', () => fetchRoster(), rosterQuery())
const initialClasses = useSmsCardData('attendance-classes', fetchClasses, { canEdit: canEdit.value })
await Promise.all([initialRoster, initialClasses])
applyRoster(initialRoster.data.value)
if (initialRoster.data.value && classId.value === undefined) classId.value = initialRoster.data.value.classId
classes.value = initialClasses.data.value ?? []
const { loading, error, hasData, scopeMatches, canAct, refresh: load } = useSmsCardRefresh(rosterQuery, {
  request: fetchRoster, apply: applyRoster, errorMessage,
  initialData: !!initialRoster.data.value,
  initialError: initialRoster.error.value ? errorMessage(initialRoster.error.value) : ''
})
const writable = computed(() => canEdit.value && canAct.value && !saving.value)
watch(rosterQuery, () => {
  savedCounts.value = null
  verification.value = ''
  actionError.value = ''
})

watch(() => [props.classId, props.date, props.session] as const, ([nextClass, nextDate, nextSession]) => {
  classId.value = nextClass
  date.value = nextDate ?? today.value
  session.value = nextSession ?? 'full_day'
})

function markAll(status: Status): void {
  if (!roster.value || !writable.value) return
  const next: Record<number, Status> = {}
  for (const row of roster.value.rows) next[row.studentId] = status
  drafts.value = next
}

const pending = computed(() => {
  if (!roster.value) return 0
  return roster.value.rows.filter(row => drafts.value[row.studentId] && drafts.value[row.studentId] !== row.status).length
})

async function save(): Promise<void> {
  if (!roster.value || !writable.value) return
  const savedScope = JSON.stringify(rosterQuery())
  const entries = roster.value.rows
    .filter(row => drafts.value[row.studentId] && drafts.value[row.studentId] !== row.status)
    .map(row => ({
      studentId: row.studentId,
      status: drafts.value[row.studentId],
      remark: row.remark ?? undefined
    }))
  if (entries.length === 0) {
    actionError.value = ''
    savedCounts.value = null
    verification.value = '没有需要保存的改动'
    return
  }
  saving.value = true
  actionError.value = ''
  verification.value = ''
  savedCounts.value = null
  try {
    const result = await createCrudMutation().run<{ created: number, corrected: number }>(requestFetch, '/api/modules/sms/attendance/batch', {
      method: 'POST', receipts: false,
      body: { classId: roster.value.classId, date: date.value, session: session.value, entries }
    })
    if (savedScope !== JSON.stringify(rosterQuery())) return
    savedCounts.value = result
    await load()
  } catch (value) {
    if (savedScope !== JSON.stringify(rosterQuery())) return
    if (!isCrudOutcomeUnknown(value)) {
      actionError.value = errorMessage(value)
      return
    }
    const latest = await load()
    if (savedScope !== JSON.stringify(rosterQuery())) return
    if (latest && entries.every(entry => latest.rows.some(row => row.studentId === entry.studentId && row.status === entry.status))) {
      verification.value = '已核对，服务器记录与本次提交一致。'
    } else {
      actionError.value = '保存结果尚未确认，请刷新并核对服务器记录。'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mt-2">
    <div class="mb-1.5 flex flex-wrap items-center gap-1.5">
      <select
        v-model.number="classId"
        :disabled="saving"
        class="h-7 rounded-md border border-default bg-default px-1.5 text-xs text-toned outline-none focus:border-primary"
        :aria-label="s('班级')"
      >
        <option
          v-for="item in classes"
          :key="item.id"
          :value="item.id"
        >
          {{ item.name }}
        </option>
        <option
          v-if="roster && !classes.some(item => item.id === roster!.classId)"
          :value="roster.classId"
        >
          {{ roster.className }}
        </option>
      </select>
      <input
        v-model="date"
        :disabled="saving"
        type="date"
        class="h-7 rounded-md border border-default bg-default px-1.5 text-xs text-toned outline-none focus:border-primary"
        :aria-label="s('考勤日期')"
      >
      <select
        v-model="session"
        :disabled="saving"
        class="h-7 rounded-md border border-default bg-default px-1.5 text-xs text-toned outline-none focus:border-primary"
        :aria-label="s('考勤时段')"
      >
        <option
          v-for="option in SESSION_OPTIONS"
          :key="option.value"
          :value="option.value"
        >
          {{ s(option.label) }}
        </option>
      </select>
      <UButton
        v-if="roster && canViewStudent"
        variant="soft"
        size="xs"
        icon="i-lucide-table"
        @click="studentsOpen = true"
      >
        {{ s('查看学生表格') }}
      </UButton>
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-refresh-cw"
        :loading="loading"
        :disabled="saving"
        @click="load"
      >
        {{ s('刷新') }}
      </UButton>
    </div>

    <div
      v-if="loading && !hasData"
      class="space-y-1.5 rounded-lg border border-default p-2"
      aria-busy="true"
      :aria-label="s('正在加载考勤名单')"
    >
      <div
        v-for="n in 4"
        :key="n"
        class="h-4 animate-pulse rounded bg-elevated"
      />
    </div>

    <div
      v-else-if="error && !hasData"
      class="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
    >
      <p>{{ s(error) }}</p>
      <button
        type="button"
        class="mt-1 text-primary hover:underline"
        @click="load"
      >
        {{ s('重试') }}
      </button>
    </div>

    <template v-else-if="roster">
      <div
        class="mb-1 min-h-5 text-xs"
        role="status"
        aria-live="polite"
      >
        <span
          v-if="loading"
          class="text-muted"
        >{{ s('正在更新数据…') }}</span>
        <span
          v-else-if="error"
          class="text-error"
        >{{ s('更新失败，保留上次结果：{error}', { error: s(error) }) }}</span>
        <button
          v-if="error && !loading"
          type="button"
          class="ml-1 text-primary hover:underline"
          @click="load"
        >
          {{ s('重试') }}
        </button>
        <span
          v-if="!scopeMatches"
          class="ml-1 text-muted"
        >{{ s('当前显示上次查询结果，新范围加载完成前不可修改。') }}</span>
      </div>
      <p class="mb-1 text-[11px] text-muted">
        {{ s('{name} · {date} · 共 {count} 人', { name: roster.className, date: roster.date, count: roster.rows.length }) }}
        <span v-if="canEdit"> · {{ s('已修改 {count} 人', { count: pending }) }}</span>
      </p>

      <div
        v-if="canEdit"
        class="mb-1.5 flex flex-wrap items-center gap-1.5"
      >
        <UButton
          color="neutral"
          variant="soft"
          size="xs"
          :disabled="!writable"
          @click="markAll('present')"
        >
          {{ s('全部出勤') }}
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          size="xs"
          :disabled="!writable"
          @click="markAll('absent')"
        >
          {{ s('全部缺勤') }}
        </UButton>
        <UButton
          color="primary"
          size="xs"
          icon="i-lucide-save"
          :loading="saving"
          :disabled="!writable"
          @click="save"
        >
          {{ s('保存考勤') }}
        </UButton>
      </div>

      <p
        v-if="actionError"
        class="mb-1 text-xs text-error"
      >
        {{ s(actionError) }}
      </p>
      <p
        v-if="notice"
        class="mb-1 text-[11px] text-emerald-600 dark:text-emerald-400"
      >
        {{ s(notice) }}
      </p>

      <div class="overflow-hidden rounded-lg border border-default">
        <div
          v-for="row in roster.rows"
          :key="row.studentId"
          class="flex items-center gap-2 border-b border-default/60 px-2.5 py-1.5 last:border-b-0"
        >
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs text-highlighted">
              {{ row.studentName }}
              <span class="text-muted">· {{ row.studentNo }}</span>
            </p>
          </div>
          <div
            v-if="canViewStudent"
            class="flex shrink-0 gap-2 text-xs"
          >
            <button
              type="button"
              class="text-primary hover:underline"
              @click="openStudent(row.studentId)"
            >
              {{ s('查看') }}
            </button>
            <button
              v-if="canEditStudent"
              type="button"
              class="text-primary hover:underline"
              :disabled="!canAct"
              @click="openStudent(row.studentId, true)"
            >
              {{ s('编辑') }}
            </button>
          </div>
          <select
            v-if="canEdit"
            v-model="drafts[row.studentId]"
            :disabled="!writable"
            class="h-7 rounded-md border border-default bg-default px-1.5 text-xs text-toned outline-none focus:border-primary"
            :aria-label="s('{name} 的考勤状态', { name: row.studentName })"
          >
            <option
              :value="undefined"
              :disabled="!!row.status"
            >
              {{ s('未记录') }}
            </option>
            <option
              v-for="option in STATUS_OPTIONS"
              :key="option.value"
              :value="option.value"
            >
              {{ s(option.label) }}
            </option>
          </select>
          <span
            v-else
            class="text-xs text-toned"
          >
            {{ s(STATUS_OPTIONS.find(option => option.value === row.status)?.label ?? '未记录') }}
          </span>
        </div>
      </div>
    </template>
    <UModal
      v-model:open="studentsOpen"
      :title="s('{name} 学生名单', { name: roster?.className ?? '' })"
      :ui="{ content: 'sm:max-w-6xl' }"
    >
      <template #body>
        <SmsStudentTable
          v-if="studentsOpen && roster"
          :class-id="roster.classId"
          :limit="200"
        />
      </template>
    </UModal>
    <SmsRecordDialog
      v-model:open="studentRecord.dialogOpen.value"
      :title="s('学生详情 · {name}', { name: studentRecord.selected.value?.name ?? '' })"
      :record="studentRecord.selected.value"
      :fields="studentFields"
      :loading="studentRecord.detailLoading.value"
      :can-edit="canEditStudent && canAct"
      :initial-edit="initialStudentEdit"
      :saving="studentRecord.saving.value"
      :unconfirmed="studentRecord.unconfirmed.value"
      :error="s(studentRecord.detailError.value)"
      @save="studentRecord.save"
      @retry="studentRecord.retryDetail"
    />
  </div>
</template>
