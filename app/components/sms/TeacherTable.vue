<script setup lang="ts">
import type { SmsRecordField } from '../../composables/useSmsRecord'
import type { SmsToolTable } from '../../composables/useSmsChat'
import { exportSmsRowsCsv } from '../../composables/useSmsRecord'

const { s } = useSmsLocale()

/**
 * Chat component `sms.teacher-table`.
 *
 * Rows come from the permission-checked generic CRUD API, which supports
 * server-side search, sorting and pagination. The model only supplies a query;
 * clicking a name opens the detail dialog, with inline editing for
 * `sms.teachers.update`.
 */
interface TeacherRow {
  id: number
  userId: number
  name: string | null
  employeeNo: string | null
}

interface TeacherPage {
  items: TeacherRow[]
  pagination: { page: number, pageSize: number, total: number, totalPages: number }
}

const props = defineProps<{
  query?: string
  limit?: number
  teacherId?: number
  userId?: number
}>()

const { can } = useSmsPermission()
const requestFetch = useRequestFetch()
const localePath = useLocalePath()
const canEdit = computed(() => can('teachers', 'update'))

const teachers = ref<TeacherRow[]>([])
const loading = ref(true)
const error = ref('')
const search = ref(props.query ?? '')
const sortKey = ref<'name' | 'employeeNo'>('name')
const sortAsc = ref(true)
const page = ref(1)
const total = ref(0)
const pageCount = ref(1)
const selectedIds = ref<Set<string>>(new Set())
const initialEdit = ref(false)

const pageSize = computed(() => Math.min(Math.max(props.limit ?? 10, 1), 100))

function statusOf(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined
  const direct = (value as { statusCode?: unknown }).statusCode
  if (typeof direct === 'number') return direct
  const status = (value as { status?: unknown }).status
  if (typeof status === 'number') return status
  const response = (value as { response?: { status?: unknown } }).response
  return typeof response?.status === 'number' ? response.status : undefined
}

function errorMessage(value: unknown): string {
  if (statusOf(value) === 403) return '没有权限查看教师名单，请在 Apps 中确认角色权限。'
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const message = (value as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return '加载教师失败'
}

function queryScope() {
  const clean = search.value.trim()
  return {
    page: page.value,
    pageSize: pageSize.value,
    sort: sortKey.value,
    order: sortAsc.value ? 'asc' : 'desc',
    id: props.teacherId,
    userId: props.userId,
    ...(clean ? { search: clean } : {})
  }
}
function fetchTeachers(query = queryScope()) {
  return requestFetch<TeacherPage>('/api/dashboard/data/teachers', { query })
}

function applyTeachers(response: TeacherPage | null | undefined) {
  teachers.value = response?.items ?? []
  total.value = response?.pagination?.total ?? teachers.value.length
  pageCount.value = response?.pagination?.totalPages ?? Math.max(1, Math.ceil(total.value / pageSize.value))
}

let requestRevision = 0
async function load(): Promise<void> {
  const revision = ++requestRevision
  const query = queryScope()
  const isCurrent = () => revision === requestRevision && JSON.stringify(query) === JSON.stringify(queryScope())
  loading.value = true
  error.value = ''
  try {
    const result = await fetchTeachers(query)
    if (isCurrent()) applyTeachers(result)
  } catch (value) {
    if (isCurrent()) error.value = errorMessage(value)
  } finally {
    if (revision === requestRevision) loading.value = false
  }
}

const initial = await useSmsCardData('teachers', fetchTeachers, {
  search: search.value.trim(), id: props.teacherId, userId: props.userId,
  page: page.value, pageSize: pageSize.value, sort: sortKey.value, order: sortAsc.value ? 'asc' : 'desc'
})
applyTeachers(initial.data.value)
error.value = initial.error.value ? errorMessage(initial.error.value) : ''
loading.value = false

watch(() => props.query, (value) => {
  search.value = value ?? ''
  page.value = 1
})

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void load()
  }, 300)
})
onBeforeUnmount(() => {
  requestRevision++
  if (searchTimer) clearTimeout(searchTimer)
})

watch([sortKey, sortAsc, pageSize, () => props.teacherId, () => props.userId], () => {
  page.value = 1
  void load()
})

function goPage(next: number): void {
  if (next < 1 || next > pageCount.value) return
  page.value = next
  void load()
}

const table = computed<SmsToolTable>(() => ({
  columns: [
    { key: 'name', label: s('姓名') },
    { key: 'employeeNo', label: s('工号') },
    { key: 'userId', label: s('用户 ID'), format: 'number' }
  ],
  rows: teachers.value as unknown as Array<Record<string, unknown>>,
  total: total.value
}))

const selectedRows = computed(() => teachers.value.filter(row => selectedIds.value.has(String(row.id))))

function toggleRow(id: string): void {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function exportSelected(): void {
  if (selectedRows.value.length === 0) return
  exportSmsRowsCsv(
    `teachers-${new Date().toISOString().slice(0, 10)}.csv`,
    table.value.columns,
    selectedRows.value as unknown as Array<Record<string, unknown>>
  )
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
  table: 'teachers',
  fallbackError: '加载教师详情失败',
  onSaved: (item, id) => {
    const row = teachers.value.find(row => row.id === id)
    if (!item) teachers.value = teachers.value.filter(row => row.id !== id)
    else if (row) Object.assign(row, { name: item.name, employeeNo: item.employeeNo })
    void load()
  }
})

const detailFields = computed<SmsRecordField[]>(() => [
  { key: 'name', label: s('姓名') },
  { key: 'employeeNo', label: s('工号') },
  { key: 'userId', label: s('用户 ID'), type: 'number', editable: false, mask: true }
])

const profile = useSmsProfile()
function handleRowClick(row: Record<string, unknown>): void {
  void profile.open('teachers', Number(row.id), canEdit.value ? () => handleRowEdit(row) : undefined)
}

function handleRowEdit(row: Record<string, unknown>): void {
  if (!canEdit.value) return
  initialEdit.value = true
  void openRecord(Number(row.id))
}
</script>

<template>
  <div class="mt-2">
    <div class="mb-1.5 flex flex-wrap items-center gap-1.5">
      <input
        v-model="search"
        type="search"
        :placeholder="s('搜索姓名或工号')"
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
        <option value="employeeNo">
          {{ s('按工号') }}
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
      v-if="loading && teachers.length === 0"
      class="space-y-1.5 rounded-lg border border-default p-2"
      aria-busy="true"
      :aria-label="s('正在加载教师')"
    >
      <div
        v-for="n in 3"
        :key="n"
        class="h-4 animate-pulse rounded bg-elevated"
      />
    </div>

    <div
      v-else-if="error && teachers.length === 0"
      class="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
    >
      <p>{{ s(error) }}</p>
      <div class="mt-1 flex gap-2">
        <button
          type="button"
          class="text-primary hover:underline"
          @click="load"
        >
          {{ s('重试') }}
        </button>
        <NuxtLink
          :to="localePath('/sms/apps/teachers')"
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
        :title="s('教师名单')"
        link-key="name"
        row-clickable
        selectable
        :can-edit="canEdit"
        :selected="selectedIds"
        :page="page"
        :page-count="pageCount"
        :loading="loading"
        @row-click="handleRowClick"
        @row-edit="handleRowEdit"
        @toggle-row="toggleRow"
        @page-change="goPage"
        @refresh="load"
      />
    </template>

    <SmsRecordDialog
      v-model:open="dialogOpen"
      :title="s('教师详情 · {name}', { name: selected?.name ?? '' })"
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
    />
  </div>
</template>
