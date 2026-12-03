<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-scores-import' })

const { s } = useSmsLocale()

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

interface ImportRow {
  line: number
  status: string
  message?: string
  studentNo?: string
  name?: string
}

interface ImportResult {
  batchId: string
  total: number
  valid: number
  invalid: number
  imported: number
  skipped: number
  dryRun: boolean
  rows: ImportRow[]
  errorsCsv: string
}

useHead(() => ({ title: s('SMS 成绩导入') }))

const exams = ref<ExamRow[]>([])
const examId = ref('')
const rawCsv = ref('')
const parsedRows = ref<string[][]>([])
const headers = ref<string[]>([])
const studentNoIndex = ref('')
const scoreIndex = ref('')
const step = ref<1 | 2 | 3>(1)
const running = ref(false)
const error = ref('')
const preview = ref<ImportResult | null>(null)
const result = ref<ImportResult | null>(null)

const examOptions = computed(() => exams.value.map(exam => ({
  label: `${exam.name} · ${exam.className ?? ''} · ${exam.examDate}`,
  value: String(exam.id)
})))

const columnOptions = computed(() => headers.value.map((header, index) => ({
  label: s('{p0}（第 {p1} 列）', { p0: header || s('第 {p0} 列', { p0: index + 1 }), p1: index + 1 }),
  value: String(index)
})))

const studentNoColumn = computed(() => Number(studentNoIndex.value))
const scoreColumn = computed(() => Number(scoreIndex.value))
const canPreview = computed(() => Boolean(examId.value)
  && Number.isSafeInteger(studentNoColumn.value) && studentNoColumn.value >= 0
  && Number.isSafeInteger(scoreColumn.value) && scoreColumn.value >= 0)

async function loadExams(): Promise<void> {
  try {
    exams.value = await requestFetch<ExamRow[]>('/api/modules/sms/exams', { query: { limit: 200 } })
  } catch (err) {
    error.value = err instanceof Error ? err.message : s('考试列表加载失败')
  }
}

/** 与服务端一致的轻量 CSV 解析，只用于列映射与重组。 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') inQuotes = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') field += char
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter(cells => cells.some(cell => cell.trim() !== ''))
}

function escapeCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

function detectColumn(aliases: string[]): number {
  return headers.value.findIndex(header => aliases.includes(header.trim().toLowerCase().replace(/\s+/g, '')))
}

function analyzeCsv(): void {
  error.value = ''
  preview.value = null
  result.value = null
  const rows = parseCsv(rawCsv.value)
  if (rows.length < 2) {
    error.value = s('CSV 至少需要表头和一行数据')
    return
  }
  parsedRows.value = rows
  headers.value = rows[0]!
  const studentNo = detectColumn(['studentno', 'student_no', '学号'])
  const score = detectColumn(['score', '成绩', '分数'])
  studentNoIndex.value = studentNo >= 0 ? String(studentNo) : ''
  scoreIndex.value = score >= 0 ? String(score) : ''
  step.value = 2
}

async function onFile(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  rawCsv.value = await file.text()
  analyzeCsv()
}

function buildCanonicalCsv(): string {
  const body = parsedRows.value.slice(1).map(row => [
    (row[studentNoColumn.value] ?? '').trim(),
    (row[scoreColumn.value] ?? '').trim()
  ].map(escapeCell).join(','))
  return ['studentNo,score', ...body].join('\n')
}

async function submit(dryRun: boolean): Promise<void> {
  error.value = ''
  const id = Number(examId.value)
  if (!Number.isSafeInteger(id) || id <= 0) {
    error.value = s('请选择考试')
    return
  }
  if (!canPreview.value) {
    error.value = s('请完成字段映射')
    return
  }
  running.value = true
  try {
    const response = await requestFetch<ImportResult>('/api/modules/sms/scores/import', {
      method: 'POST',
      body: { examId: id, csv: buildCanonicalCsv(), dryRun }
    })
    if (dryRun) {
      preview.value = response
    } else {
      result.value = response
      step.value = 3
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : s('导入失败')
  } finally {
    running.value = false
  }
}

function downloadErrors(source: ImportResult | null): void {
  if (!source?.errorsCsv) return
  const blob = new Blob([source.errorsCsv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `scores-errors-${source.batchId}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function restart(): void {
  step.value = 1
  rawCsv.value = ''
  parsedRows.value = []
  headers.value = []
  studentNoIndex.value = ''
  scoreIndex.value = ''
  preview.value = null
  result.value = null
  error.value = ''
}

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:scores/import:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}`,
  async () => {
    await loadExams()
    return {
      exams: exams.value,
      error: error.value
    }
  }
)
if (initialState.value) {
  exams.value = initialState.value.exams
  error.value = initialState.value.error
}
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-4xl space-y-4">
      <header>
        <h1 class="text-lg font-semibold text-highlighted">
          {{ s('成绩导入') }}
        </h1>
        <p class="mt-1 text-xs text-muted">
          {{ s('上传 → 字段映射/干跑预览 → 确认写入，共三步。') }}
        </p>
      </header>

      <ol class="flex items-center gap-2 text-xs text-muted">
        <li :class="step >= 1 ? 'text-primary' : ''">
          {{ s('1. 上传') }}
        </li>
        <li>→</li>
        <li :class="step >= 2 ? 'text-primary' : ''">
          {{ s('2. 映射与预览') }}
        </li>
        <li>→</li>
        <li :class="step >= 3 ? 'text-primary' : ''">
          {{ s('3. 完成') }}
        </li>
      </ol>

      <p
        v-if="error"
        class="rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
      >
        {{ error }}
      </p>

      <section
        v-if="step === 1"
        class="space-y-3 rounded-xl border border-default bg-default p-4"
      >
        <USelect
          v-model="examId"
          :items="examOptions"
          :placeholder="s('选择考试')"
          value-key="value"
        />
        <div class="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".csv,text/csv"
            class="text-xs"
            @change="onFile"
          >
          <span class="text-xs text-muted">{{ s('或直接粘贴 CSV') }}</span>
        </div>
        <UTextarea
          v-model="rawCsv"
          placeholder="studentNo,score&#10;S001,92.5"
          :rows="6"
          class="w-full font-mono"
        />
        <UButton
          :disabled="!rawCsv.trim()"
          @click="analyzeCsv()"
        >
          {{ s('解析并进入映射') }}
        </UButton>
      </section>

      <section
        v-if="step >= 2 && step < 3"
        class="space-y-3 rounded-xl border border-default bg-default p-4"
      >
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('学号列') }}</span>
            <USelect
              v-model="studentNoIndex"
              :items="columnOptions"
              value-key="value"
              :placeholder="s('选择列')"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('成绩列') }}</span>
            <USelect
              v-model="scoreIndex"
              :items="columnOptions"
              value-key="value"
              :placeholder="s('选择列')"
            />
          </label>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <UButton
            variant="soft"
            :loading="running"
            :disabled="!canPreview"
            @click="submit(true)"
          >
            {{ s('干跑预览') }}
          </UButton>
          <UButton
            color="success"
            :loading="running"
            :disabled="!canPreview || !preview || preview.valid === 0"
            @click="submit(false)"
          >
            {{ s('确认导入') }}
          </UButton>
          <UButton
            variant="ghost"
            @click="restart()"
          >
            {{ s('重新上传') }}
          </UButton>
        </div>

        <div
          v-if="preview"
          class="space-y-2 border-t border-default pt-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs text-muted">
              {{ s('预览：共 {p0} 行，有效 {p1}，无效 {p2}。', { p0: preview.total, p1: preview.valid, p2: preview.invalid }) }}
            </p>
            <UButton
              v-if="preview.invalid > 0"
              size="xs"
              variant="soft"
              icon="i-lucide-download"
              @click="downloadErrors(preview)"
            >
              {{ s('下载错误 CSV') }}
            </UButton>
          </div>
          <div class="max-h-64 overflow-y-auto">
            <DashboardBusinessTable
              :items="preview.rows"
              :fields="[{ key: 'line', label: s('行'), type: 'number' }, { key: 'studentNo', label: s('学号'), type: 'text' }, { key: 'status', label: s('状态'), type: 'text' }, { key: 'message', label: s('说明'), type: 'text' }]"
              row-key="line"
            >
              <template #table-line="{ item: row }">
                <div class="py-1 pr-2">
                  {{ row.line }}
                </div>
              </template>
              <template #table-studentNo="{ item: row }">
                <div class="py-1 pr-2">
                  {{ row.studentNo ?? '—' }}
                </div>
              </template>
              <template #table-status="{ item: row }">
                <div class="py-1 pr-2">
                  {{ row.status }}
                </div>
              </template>
              <template #table-message="{ item: row }">
                <div class="py-1">
                  {{ row.message ?? '' }}
                </div>
              </template>
            </DashboardBusinessTable>
          </div>
        </div>
      </section>

      <section
        v-if="step === 3 && result"
        class="space-y-3 rounded-xl border border-default bg-default p-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-medium text-highlighted">
            {{ s('导入完成') }}
          </h2>
          <UButton
            v-if="result.invalid > 0"
            size="xs"
            variant="soft"
            icon="i-lucide-download"
            @click="downloadErrors(result)"
          >
            {{ s('下载错误 CSV') }}
          </UButton>
        </div>
        <p class="text-xs text-muted">
          {{ s('共 {p0} 行，有效 {p1}，无效 {p2}，已写入 {p3}，跳过 {p4}。', { p0: result.total, p1: result.valid, p2: result.invalid, p3: result.imported, p4: result.skipped }) }}
        </p>
        <UButton
          variant="soft"
          @click="restart()"
        >
          {{ s('再导入一批') }}
        </UButton>
      </section>
    </div>
  </div>
</template>
