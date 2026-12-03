<script setup lang="ts">
import type { SmsRecordField, SmsRecordFieldOption } from '../../composables/useSmsRecord'
import type { SmsToolTable } from '../../composables/useSmsChat'
import { exportSmsRowsCsv } from '../../composables/useSmsRecord'

const { s, dateLocale } = useSmsLocale()

/**
 * Chat component `sms.student-table`.
 *
 * Rows come from the permission-checked module API; the model can only pass a
 * search query and a page size. The table adds search, sorting, paging,
 * selection/CSV export, and a detail dialog with permission-gated editing.
 */
interface StudentRow {
  id: number
  name: string
  studentNo: string
  classId: number | null
  className?: string | null
  englishName?: string | null
}

const props = defineProps<{
  query?: string
  limit?: number
  classId?: number
  studentId?: number
  cursor?: number
}>()

const { can } = useSmsPermission()
const requestFetch = useRequestFetch()
const localePath = useLocalePath()
const canEdit = computed(() => can('students', 'update'))

const students = ref<StudentRow[]>([])
const loading = ref(true)
const error = ref('')
const search = ref(props.query ?? '')
const sortKey = ref<'name' | 'studentNo'>('name')
const sortAsc = ref(true)
const page = ref(1)
const selectedIds = ref<Set<string>>(new Set())
const classes = ref<Array<{ id: number, name: string }>>([])
const classesLoaded = ref(false)
const initialEdit = ref(false)

const pageSize = computed(() => Math.min(Math.max(props.limit ?? 10, 1), 100))

function statusOf(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined
  const direct = (value as { statusCode?: unknown, status?: unknown }).statusCode
  if (typeof direct === 'number') return direct
  const status = (value as { status?: unknown }).status
  if (typeof status === 'number') return status
  const response = (value as { response?: { status?: unknown } }).response
  return typeof response?.status === 'number' ? response.status : undefined
}

function errorMessage(value: unknown): string {
  if (statusOf(value) === 403) return '没有权限查看学生名单，请在 Apps 中确认角色权限。'
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const message = (value as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return '加载学生失败'
}

function queryScope() {
  return {
    q: search.value.trim(), classId: props.classId, studentId: props.studentId, cursor: props.cursor,
    limit: Math.min(Math.max(props.limit ?? 50, 1), 200)
  }
}
function fetchStudents(query = queryScope()) {
  return requestFetch<StudentRow[]>('/api/modules/sms/students', {
    query
  })
}

let requestRevision = 0
async function load(keepPage = false): Promise<void> {
  const revision = ++requestRevision
  const query = queryScope()
  const isCurrent = () => revision === requestRevision && JSON.stringify(query) === JSON.stringify(queryScope())
  loading.value = true
  error.value = ''
  try {
    const rows = await fetchStudents(query)
    if (!isCurrent()) return
    students.value = Array.isArray(rows) ? rows : []
    if (!keepPage) page.value = 1
    selectedIds.value = keepPage
      ? new Set(students.value.filter(row => selectedIds.value.has(String(row.id))).map(row => String(row.id)))
      : new Set()
  } catch (value) {
    if (isCurrent()) error.value = errorMessage(value)
  } finally {
    if (revision === requestRevision) loading.value = false
  }
}

const initial = await useSmsCardData('students', fetchStudents, {
  q: search.value.trim(), classId: props.classId, studentId: props.studentId, cursor: props.cursor,
  limit: Math.min(Math.max(props.limit ?? 50, 1), 200)
})
students.value = initial.data.value ?? []
error.value = initial.error.value ? errorMessage(initial.error.value) : ''
loading.value = false

watch(() => props.query, (value) => {
  search.value = value ?? ''
})
watch(() => [props.classId, props.studentId, props.cursor, props.limit], () => void load())

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void load()
  }, 300)
})
onBeforeUnmount(() => {
  requestRevision++
  if (searchTimer) clearTimeout(searchTimer)
})

const sorted = computed(() => {
  const rows = [...students.value]
  rows.sort((a, b) => {
    const left = String(a[sortKey.value] ?? '')
    const right = String(b[sortKey.value] ?? '')
    const result = left.localeCompare(right, dateLocale.value)
    return sortAsc.value ? result : -result
  })
  return rows
})

const total = computed(() => sorted.value.length)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const paged = computed(() => sorted.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))

watch([pageSize, total], () => {
  if (page.value > pageCount.value) page.value = pageCount.value
})

const table = computed<SmsToolTable>(() => ({
  columns: [
    { key: 'name', label: s('姓名') },
    { key: 'englishName', label: s('英文姓名') },
    { key: 'studentNo', label: s('学号') },
    { key: 'className', label: s('班级') }
  ],
  rows: paged.value as unknown as Array<Record<string, unknown>>,
  total: total.value
}))

const selectedRows = computed(() => students.value.filter(row => selectedIds.value.has(String(row.id))))

function toggleRow(id: string): void {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function exportSelected(): void {
  if (selectedRows.value.length === 0) return
  exportSmsRowsCsv(
    `students-${new Date().toISOString().slice(0, 10)}.csv`,
    table.value.columns,
    selectedRows.value as unknown as Array<Record<string, unknown>>
  )
}

/** Class names are only needed for the dialog; missing permission falls back to IDs. */
let classesLoading = false
async function ensureClasses(): Promise<void> {
  if (!canEdit.value || classesLoaded.value || classesLoading) return
  classesLoading = true
  try {
    const response = await requestFetch<{ items: Array<{ id: number, name: string }> }>('/api/dashboard/data/classes', {
      query: { pageSize: 100 }
    })
    classes.value = (response.items ?? []).map(item => ({ id: Number(item.id), name: String(item.name) }))
    classesLoaded.value = true
  } catch {
    // Keep ID-only display when the viewer cannot read classes.
  } finally {
    classesLoading = false
  }
}

const {
  dialogOpen,
  selected,
  detailLoading,
  detailError,
  saving,
  unconfirmed,
  open: openRecord,
  retryDetail,
  save: saveRecord
} = useChatRecord({
  table: 'students',
  fallbackError: '加载学生详情失败',
  onSaved: (item, id) => {
    const row = students.value.find(row => row.id === id)
    if (!item || (props.classId && item.classId !== props.classId)) {
      students.value = students.value.filter(row => row.id !== id)
    } else if (row) {
      const classId = typeof item.classId === 'number' ? item.classId : null
      row.className = classes.value.find(option => option.id === classId)?.name ?? (classId === row.classId ? row.className : null)
      Object.assign(row, { name: item.name, englishName: item.englishName, studentNo: item.studentNo, classId })
    }
    void load(true)
  }
})

const classOptions = computed<SmsRecordFieldOption[]>(() => {
  const options: SmsRecordFieldOption[] = [{ label: s('未分班'), value: null }]
  const current = selected.value?.classId
  if (typeof current === 'number' && !classes.value.some(item => item.id === current)) {
    options.push({ label: s('班级 #{id}', { id: current }), value: current })
  }
  for (const item of classes.value) options.push({ label: item.name, value: item.id })
  return options
})

const detailFields = computed<SmsRecordField[]>(() => [
  { key: 'name', label: s('姓名'), required: true },
  { key: 'englishName', label: s('英文姓名') },
  { key: 'preferredName', label: s('常用姓名') },
  { key: 'studentNo', label: s('学号'), required: true },
  { key: 'classId', label: s('班级'), type: 'select', options: classOptions.value },
  { key: 'userId', label: s('用户 ID'), type: 'number', editable: false, mask: true }
])

function openDetail(row: StudentRow, edit = false): void {
  initialEdit.value = edit && canEdit.value
  void ensureClasses()
  void openRecord(row.id)
}

const profile = useSmsProfile()
function handleRowClick(row: Record<string, unknown>): void {
  void profile.open('students', Number(row.id), canEdit.value ? () => handleRowEdit(row) : undefined)
}

function handleRowEdit(row: Record<string, unknown>): void {
  if (canEdit.value) openDetail(row as unknown as StudentRow, true)
}
</script>

<template>
  <div class="mt-2">
    <div class="mb-1.5 flex flex-wrap items-center gap-1.5">
      <input
        v-model="search"
        type="search"
        :placeholder="s('搜索姓名或学号')"
        class="h-7 min-w-0 flex-1 rounded-md border border-default bg-default px-2 text-xs text-highlighted outline-none focus:border-primary"
      >
      <select
        v-model="sortKey"
        class="h-7 rounded-md border border-default bg-default px-1.5 text-xs text-toned outline-none focus:border-primary"
        :aria-label="s('排序字段')"
      >
        <option value="name">
          {{ s('按姓名') }}
        </option>
        <option value="studentNo">
          {{ s('按学号') }}
        </option>
      </select>
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        :icon="sortAsc ? 'i-lucide-arrow-up-a-z' : 'i-lucide-arrow-down-z-a'"
        :aria-label="sortAsc ? s('升序') : s('降序')"
        @click="sortAsc = !sortAsc"
      />
      <UButton
        v-if="selectedRows.length"
        color="neutral"
        variant="soft"
        size="xs"
        icon="i-lucide-file-down"
        @click="exportSelected"
      >
        {{ s('导出') }} {{ selectedRows.length }}
      </UButton>
    </div>

    <div
      v-if="loading && students.length === 0"
      class="space-y-1.5 rounded-lg border border-default p-2"
      aria-busy="true"
      :aria-label="s('正在加载学生')"
    >
      <div
        v-for="n in 3"
        :key="n"
        class="h-4 animate-pulse rounded bg-elevated"
      />
    </div>

    <div
      v-else-if="error && students.length === 0"
      class="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
    >
      <p>{{ s(error) }}</p>
      <div class="mt-1 flex gap-2">
        <button
          type="button"
          class="text-primary hover:underline"
          @click="load()"
        >
          {{ s('重试') }}
        </button>
        <NuxtLink
          :to="localePath('/sms/students')"
          class="text-primary hover:underline"
        >
          {{ s('在 Apps 中打开') }}
        </NuxtLink>
      </div>
    </div>

    <template v-else>
      <p
        v-if="error"
        role="alert"
        class="mb-2 text-xs text-error"
      >
        {{ s(error) }}
      </p>
      <SmsInteractiveTable
        :table="table"
        :title="s('学生名单')"
        link-key="name"
        row-clickable
        selectable
        :can-edit="canEdit"
        :selected="selectedIds"
        :page="page"
        :page-count="pageCount"
        :loading="loading"
        :result-label="s('本次结果')"
        @row-click="handleRowClick"
        @row-edit="handleRowEdit"
        @toggle-row="toggleRow"
        @page-change="page = $event"
        @refresh="load"
      />
      <p
        v-if="students.length >= Math.min(Math.max(limit ?? 50, 1), 200)"
        class="mt-2 text-xs text-muted"
      >
        {{ s('当前已达到本次查询上限，可继续搜索，或到学生管理查看完整名单。') }}
        <NuxtLink
          :to="localePath('/sms/students')"
          class="text-primary hover:underline"
        >{{ s('打开学生管理') }}</NuxtLink>
      </p>
    </template>

    <SmsRecordDialog
      v-model:open="dialogOpen"
      :title="s('学生详情 · {name}', { name: selected?.name ?? '' })"
      :record="selected"
      :fields="detailFields"
      :loading="detailLoading"
      :can-edit="canEdit"
      :initial-edit="initialEdit"
      :saving="saving"
      :unconfirmed="unconfirmed"
      :error="s(detailError)"
      @save="saveRecord"
      @retry="retryDetail"
    >
      <template v-if="can('awards', 'read') && selected?.id" #detail-after>
        <SmsStudentAwardList :key="String(selected.id)" :student-id="Number(selected.id)" />
      </template>
    </SmsRecordDialog>
  </div>
</template>
