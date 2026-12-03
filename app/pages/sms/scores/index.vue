<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-scores' })

const { s } = useSmsLocale()
const localePath = useLocalePath()

const requestFetch = useRequestFetch()
const ssrUser = useAuth().user
const ssrRoute = useRoute()

interface ExamRow {
  id: number
  name: string
  className: string | null
  examDate: string
  status: string
}

interface ClassRow {
  id: number
  name: string
}

interface ScoreRow {
  id: number
  examId: number
  examName: string
  examDate: string
  fullScore: number
  examStatus: string
  className: string | null
  subjectName: string | null
  studentId: number
  studentName: string | null
  studentNo: string | null
  score: number | null
  absent: boolean
  remark: string | null
}

useHead(() => ({ title: s('SMS 成绩查询') }))

const route = useRoute()
const exams = ref<ExamRow[]>([])
const classes = ref<ClassRow[]>([])
const rows = ref<ScoreRow[]>([])
const examId = ref('')
const classId = ref('')
const { selectedId: childId, ready: childrenReady } = useSmsChildren()
const search = ref(typeof route.query.q === 'string' ? route.query.q : '')
const loading = ref(false)
const initialized = ref(false)
const error = ref('')

const examOptions = computed(() => [
  { label: s('全部考试'), value: '__all__' },
  ...exams.value.map(exam => ({
    label: `${exam.name} · ${exam.className ?? ''} · ${exam.examDate}`,
    value: String(exam.id)
  }))
])

const classOptions = computed(() => [
  { label: s('全部班级'), value: '__all__' },
  ...classes.value.map(item => ({ label: item.name, value: String(item.id) }))
])

function csvCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded
}

async function loadOptions(): Promise<void> {
  const [examRows, classRows] = await Promise.all([
    requestFetch<ExamRow[]>('/api/modules/sms/exams', { query: { limit: 200 } }).catch(() => []),
    requestFetch<ClassRow[]>('/api/modules/sms/classes', { query: { limit: 200 } }).catch(() => [])
  ])
  exams.value = examRows
  classes.value = classRows
}

// Fetch this class's assessments so large schools are not limited to the
// first 200 exams across the entire organization.
let examOptionsRequest = 0
async function loadClassExams(): Promise<void> {
  const request = ++examOptionsRequest
  try {
    const data = await requestFetch<ExamRow[]>('/api/modules/sms/exams', {
      query: { classId: classId.value || undefined, limit: 200 }
    })
    if (request === examOptionsRequest) exams.value = data
  } catch (err) {
    if (request === examOptionsRequest) {
      exams.value = []
      error.value = err instanceof Error ? err.message : s('考试列表加载失败')
    }
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    rows.value = await requestFetch<ScoreRow[]>('/api/modules/sms/scores', {
      query: {
        examId: examId.value || undefined,
        classId: classId.value || undefined,
        studentId: childId.value ?? undefined,
        q: search.value.trim() || undefined,
        limit: 200
      }
    })
  } catch (err) {
    error.value = err instanceof Error ? err.message : s('成绩列表加载失败')
  } finally {
    loading.value = false
    initialized.value = true
  }
}

function formatScore(row: ScoreRow): string {
  if (row.absent) return s('缺考')
  return row.score === null ? s('未录入') : `${row.score} / ${row.fullScore}`
}

function exportCsv(): void {
  if (rows.value.length === 0) return
  const header = 'examDate,examName,className,subjectName,studentNo,studentName,score,fullScore,absent'
  const body = rows.value.map(row => [
    row.examDate,
    row.examName,
    row.className ?? '',
    row.subjectName ?? '',
    row.studentNo ?? '',
    row.studentName ?? '',
    row.score === null ? '' : String(row.score),
    String(row.fullScore),
    row.absent ? '1' : '0'
  ].map(csvCell).join(','))
  const blob = new Blob([`\uFEFF${[header, ...body].join('\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `scores-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

let debounce: ReturnType<typeof setTimeout> | null = null

onBeforeUnmount(() => {
  if (debounce) clearTimeout(debounce)
})
await childrenReady

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:scores/index:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}:${childId.value ?? 'all'}`,
  async () => {
    await loadOptions()
    await load()
    return {
      exams: exams.value,
      classes: classes.value,
      rows: rows.value,
      initialized: initialized.value,
      error: error.value
    }
  }
)
if (initialState.value) {
  exams.value = initialState.value.exams
  classes.value = initialState.value.classes
  rows.value = initialState.value.rows
  initialized.value = initialState.value.initialized
  error.value = initialState.value.error
}

watch([examId, childId], () => void load())
watch(classId, async () => {
  examId.value = ''
  await loadClassExams()
  await load()
})
watch(search, () => {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => void load(), 300)
})
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-5xl space-y-4">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('成绩查询') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('仅展示当前用户可见班级与已发布考试（教师可见草稿）。') }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <UButton
            size="xs"
            variant="soft"
            icon="i-lucide-download"
            :disabled="rows.length === 0"
            @click="exportCsv()"
          >
            {{ s('导出 CSV') }}
          </UButton>
          <UButton
            size="xs"
            variant="ghost"
            icon="i-lucide-refresh-cw"
            :loading="loading"
            @click="load()"
          >
            {{ s('刷新') }}
          </UButton>
          <UButton
            size="xs"
            variant="soft"
            icon="i-lucide-upload"
            :to="localePath('/sms/scores/import')"
          >
            {{ s('成绩导入') }}
          </UButton>
        </div>
      </header>

      <div class="flex flex-wrap items-center gap-2">
        <UInput
          v-model="search"
          icon="i-lucide-search"
          :placeholder="s('搜索学生姓名或学号')"
          class="w-64"
        />
        <USelect
          :model-value="examId || '__all__'"
          :items="examOptions"
          value-key="value"
          class="w-72"
          @update:model-value="examId = $event === '__all__' ? '' : String($event)"
        />
        <USelect
          :model-value="classId || '__all__'"
          :items="classOptions"
          value-key="value"
          class="w-44"
          @update:model-value="classId = $event === '__all__' ? '' : String($event)"
        />
        <SmsChildSwitcher v-model="childId" />
      </div>

      <p
        v-if="error"
        class="rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
      >
        {{ error }}
      </p>

      <p
        v-if="rows.length === 200"
        class="text-xs text-muted"
      >
        {{ s('当前显示最多 200 条成绩，请选择班级和考试，或搜索学号查看完整的个人成绩。') }}
      </p>

      <div
        v-if="!initialized || (loading && rows.length === 0)"
        class="space-y-2"
      >
        <div
          v-for="index in 6"
          :key="index"
          class="h-12 animate-pulse rounded-lg border border-default bg-elevated/60"
        />
      </div>

      <p
        v-else-if="rows.length === 0"
        class="rounded-xl border border-default bg-default p-6 text-center text-sm text-muted"
      >
        {{ s('没有符合条件的成绩记录') }}
      </p>

      <div
        v-else
        class="overflow-x-auto rounded-xl border border-default"
      >
        <DashboardBusinessTable
          :items="rows"
          :fields="[{ key: 'examName', label: s('考试'), type: 'text' }, { key: 'className', label: s('班级'), type: 'text' }, { key: 'studentName', label: s('学生'), type: 'text' }, { key: 'studentNo', label: s('学号'), type: 'text' }, { key: 'score', label: s('成绩'), type: 'number' }]"
        >
          <template #table-examName="{ item: row }">
            <div class="px-3 py-2">
              <p class="text-highlighted">
                {{ row.examName }}
              </p>
              <p class="text-xs text-muted">
                {{ row.examDate }} · {{ row.subjectName ?? '—' }}
              </p>
            </div>
          </template>
          <template #table-className="{ item: row }">
            <div class="px-3 py-2 text-toned">
              {{ row.className ?? '—' }}
            </div>
          </template>
          <template #table-studentName="{ item: row }">
            <div class="px-3 py-2 text-highlighted">
              {{ row.studentName ?? `#${row.studentId}` }}
            </div>
          </template>
          <template #table-studentNo="{ item: row }">
            <div class="px-3 py-2 font-mono text-xs text-toned">
              {{ row.studentNo ?? '—' }}
            </div>
          </template>
          <template #table-score="{ item: row }">
            <div class="px-3 py-2 text-right">
              <UBadge
                :color="row.absent ? 'warning' : row.score === null ? 'neutral' : 'primary'"
                variant="soft"
                size="sm"
              >
                {{ formatScore(row) }}
              </UBadge>
            </div>
          </template>
        </DashboardBusinessTable>
      </div>

      <p class="text-center text-xs text-muted">
        {{ s('共 {p0} 条（单次最多 200 条）', { p0: rows.length }) }}
      </p>
    </div>
  </div>
</template>
