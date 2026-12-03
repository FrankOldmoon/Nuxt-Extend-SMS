<script setup lang="ts">
import type { SmsToolTable } from '../../composables/useSmsChat'
import type { SmsRecordField } from '../../composables/useSmsRecord'

const { s } = useSmsLocale()

interface ClassRow { id: number, name: string, gradeId: number | null, academicYearId: number | null, grade: string | null, homeroom: string | null, classTeacherNames: string | null }
interface ClassPage { items: ClassRow[], pagination: { total: number, totalPages: number } }
const props = defineProps<{ query?: string, classId?: number, gradeId?: number, academicYearId?: number, limit?: number }>()
const { can } = useSmsPermission()
const requestFetch = useRequestFetch()
const canEdit = computed(() => can('classes', 'update'))
const canReadStudents = computed(() => can('students', 'read'))
const search = ref(props.query ?? '')
const page = ref(1)
const pageSize = computed(() => Math.min(Math.max(props.limit ?? 20, 1), 100))
const rows = ref<ClassRow[]>([])
const total = ref(0)
const pageCount = ref(1)
const loading = ref(false)
const error = ref('')
const initialEdit = ref(false)
const studentsOpen = ref(false)
const fields = computed<SmsRecordField[]>(() => [
  { key: 'name', label: s('班级名称'), required: true },
  { key: 'gradeId', label: s('年级 ID'), type: 'number', editable: false },
  { key: 'academicYearId', label: s('学年 ID'), type: 'number', editable: false },
  { key: 'homeroom', label: s('课室') },
  { key: 'classTeacherNames', label: s('班主任') }
])
const record = useChatRecord({
  table: 'classes',
  fallbackError: '加载班级详情失败',
  onSaved: (item, id) => {
    const row = rows.value.find(row => row.id === id)
    if (!item) rows.value = rows.value.filter(row => row.id !== id)
    else if (row) Object.assign(row, { name: item.name, homeroom: item.homeroom, classTeacherNames: item.classTeacherNames })
    void load()
  }
})

function queryScope() {
  return {
    page: page.value, pageSize: pageSize.value, search: search.value.trim() || undefined,
    id: props.classId, gradeId: props.gradeId, academicYearId: props.academicYearId, sort: 'name', order: 'asc'
  }
}
function fetchClasses(query = queryScope()) {
  return requestFetch<ClassPage>('/api/dashboard/data/classes', { query })
}
function apply(data: ClassPage | null | undefined) {
  rows.value = data?.items ?? []
  total.value = data?.pagination.total ?? 0
  pageCount.value = data?.pagination.totalPages ?? 1
}
let requestRevision = 0
async function load() {
  const revision = ++requestRevision
  const query = queryScope()
  const isCurrent = () => revision === requestRevision && JSON.stringify(query) === JSON.stringify(queryScope())
  loading.value = true
  error.value = ''
  try {
    const result = await fetchClasses(query)
    if (isCurrent()) apply(result)
  } catch (cause) {
    if (isCurrent()) error.value = extractErrorMessage(cause, '加载班级失败')
  } finally {
    if (revision === requestRevision) loading.value = false
  }
}
const initial = await useSmsCardData('classes', fetchClasses, {
  search: search.value.trim(), id: props.classId, gradeId: props.gradeId, academicYearId: props.academicYearId,
  page: page.value, pageSize: pageSize.value, sort: 'name', order: 'asc'
})
apply(initial.data.value)
error.value = initial.error.value ? extractErrorMessage(initial.error.value, '加载班级失败') : ''

watch(() => props.query, (value) => {
  search.value = value ?? ''
})
watch([pageSize, () => props.classId, () => props.gradeId, () => props.academicYearId], () => {
  page.value = 1
  void load()
})
let timer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    page.value = 1
    void load()
  }, 300)
})
onBeforeUnmount(() => {
  requestRevision++
  if (timer) clearTimeout(timer)
})
function changePage(value: number) {
  if (value < 1 || value > pageCount.value) return
  page.value = value
  void load()
}
const profile = useSmsProfile()
function openRow(row: Record<string, unknown>, edit = false) {
  if (!edit) return profile.open('classes', Number(row.id), canEdit.value ? () => openRow(row, true) : undefined)
  initialEdit.value = edit && canEdit.value
  void record.open(Number(row.id))
}
const table = computed<SmsToolTable>(() => ({
  columns: [{ key: 'name', label: s('班级') }, { key: 'grade', label: s('年级') }, { key: 'homeroom', label: s('课室') }, { key: 'classTeacherNames', label: s('班主任') }],
  rows: rows.value as unknown as Record<string, unknown>[], total: total.value
}))
</script>

<template>
  <div class="mt-2 space-y-2">
    <input
      v-model="search"
      type="search"
      :placeholder="s('搜索班级')"
      :aria-label="s('搜索班级')"
      class="h-8 w-full rounded-md border border-default bg-default px-2 text-xs"
    >
    <p
      v-if="error"
      class="text-xs text-error"
    >
      {{ s(error) }}
    </p>
    <SmsInteractiveTable
      :table="table"
      :title="s('班级列表')"
      link-key="name"
      row-clickable
      :can-edit="canEdit"
      :page="page"
      :page-count="pageCount"
      :loading="loading"
      @row-click="openRow($event)"
      @row-edit="openRow($event, true)"
      @page-change="changePage"
      @refresh="load"
    />
    <UButton
      v-if="record.selected.value && canReadStudents"
      size="xs"
      variant="soft"
      @click="studentsOpen = true"
    >
      {{ s('查看 {name} 学生表格', { name: record.selected.value.name }) }}
    </UButton>
    <SmsRecordDialog
      v-model:open="record.dialogOpen.value"
      :title="s('班级详情 · {name}', { name: record.selected.value?.name ?? '' })"
      :record="record.selected.value"
      :fields="fields"
      :loading="record.detailLoading.value"
      :can-edit="canEdit"
      :initial-edit="initialEdit"
      :saving="record.saving.value"
      :unconfirmed="record.unconfirmed.value"
      :error="record.detailError.value"
      @save="record.save"
      @retry="record.retryDetail"
    >
      <template #actions>
        <UButton
          v-if="record.selected.value && canReadStudents"
          size="sm"
          variant="soft"
          @click="studentsOpen = true"
        >
          {{ s('查看学生表格') }}
        </UButton>
      </template>
    </SmsRecordDialog>
    <UModal
      v-model:open="studentsOpen"
      :title="s('{name} 学生名单', { name: record.selected.value?.name ?? '' })"
      :ui="{ content: 'sm:max-w-6xl' }"
    >
      <template #body>
        <SmsStudentTable
          v-if="studentsOpen && record.selected.value"
          :class-id="Number(record.selected.value.id)"
          :limit="200"
        />
      </template>
    </UModal>
  </div>
</template>
