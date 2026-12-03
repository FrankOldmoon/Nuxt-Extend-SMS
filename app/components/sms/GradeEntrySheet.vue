<script setup lang="ts">
import { createCrudMutation, isCrudOutcomeUnknown } from '~/utils/crudMutation'
/**
 * Chat component `sms.grade-entry-sheet`.
 *
 * Rows always come from the module API; the model only supplies `examId`.
 * Editing is limited to draft exams and requires `sms.scores.update`.
 */
interface SheetRow {
  studentId: number
  studentName: string
  studentNo: string
  scoreId: number | null
  score: number | null
  absent: boolean
  remark: string | null
}

interface SheetExam {
  id: number
  name: string
  className: string | null
  subjectName: string | null
  examDate: string
  fullScore: number
  status: string
}

interface SheetResponse {
  exam: SheetExam
  rows: SheetRow[]
}

const props = defineProps<{ examId: number }>()

const { can } = useSmsPermission()
const requestFetch = useRequestFetch()
const { s } = useSmsLocale()
const canEdit = computed(() => can('scores', 'update'))

const saving = ref(false)
const notice = ref('')
const savedCounts = ref<{ created: number, corrected: number } | null>(null)
const noticeText = computed(() => savedCounts.value ? s('已保存：新增 {created} 条，更正 {corrected} 条', savedCounts.value) : s(notice.value))
const actionError = ref('')
const exam = ref<SheetExam | null>(null)
const rows = ref<SheetRow[]>([])
const drafts = ref<Record<number, { score: string, absent: boolean }>>({})

function statusOf(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined
  const response = (value as { response?: { status?: unknown } }).response
  return typeof response?.status === 'number' ? response.status : undefined
}

function errorMessage(value: unknown): string {
  if (statusOf(value) === 403) return '没有权限查看或录入成绩，请在 Apps 中确认角色权限。'
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const message = (value as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return '加载成绩单失败'
}

const sheetQuery = () => ({ examId: props.examId })
function fetchSheet(query = sheetQuery(), signal?: AbortSignal) {
  return requestFetch<SheetResponse>('/api/modules/sms/scores/sheet', {
    query, signal
  })
}

function applySheet(data: SheetResponse | null | undefined) {
  exam.value = data?.exam ?? null
  rows.value = data?.rows ?? []
  const next: Record<number, { score: string, absent: boolean }> = {}
  for (const row of rows.value) {
    next[row.studentId] = {
      score: row.score === null ? '' : String(row.score),
      absent: row.absent
    }
  }
  drafts.value = next
}

const initial = await useSmsCardData('grade-entry', () => fetchSheet(), sheetQuery())
applySheet(initial.data.value)
const { loading, error, hasData, scopeMatches, canAct, refresh: load } = useSmsCardRefresh(sheetQuery, {
  request: fetchSheet, apply: applySheet, errorMessage,
  initialData: !!initial.data.value,
  initialError: initial.error.value ? errorMessage(initial.error.value) : ''
})

const editable = computed(() => canEdit.value && exam.value?.status === 'draft')
const writable = computed(() => editable.value && canAct.value && !saving.value)
watch(sheetQuery, () => {
  savedCounts.value = null
  notice.value = ''
  actionError.value = ''
})

interface SaveEntry {
  studentId: number
  score: number | null
  absent: boolean
  remark?: string
}

async function save(): Promise<void> {
  if (!exam.value || !writable.value) return
  const savedExamId = exam.value.id
  const entries: SaveEntry[] = []
  for (const row of rows.value) {
    const draft = drafts.value[row.studentId]
    if (!draft) continue
    const absent = draft.absent
    const score = absent || draft.score === '' ? null : Number(draft.score)
    const unchanged = row.absent === absent && (row.score ?? null) === score
    if (unchanged) continue
    entries.push({ studentId: row.studentId, score, absent, remark: row.remark ?? undefined })
  }

  if (entries.length === 0) {
    savedCounts.value = null
    notice.value = '没有需要保存的改动'
    return
  }

  saving.value = true
  actionError.value = ''
  savedCounts.value = null
  notice.value = ''
  try {
    const result = await createCrudMutation().run<{ created: number, corrected: number }>(requestFetch, '/api/modules/sms/scores', {
      method: 'POST', receipts: false,
      body: { examId: savedExamId, entries }
    })
    if (savedExamId !== props.examId) return
    savedCounts.value = result
    await load()
  } catch (value) {
    if (savedExamId !== props.examId) return
    if (!isCrudOutcomeUnknown(value)) {
      actionError.value = errorMessage(value)
      return
    }
    const latest = await load()
    if (savedExamId !== props.examId) return
    if (latest && entries.every(entry => latest.rows.some(row => row.studentId === entry.studentId && row.score === entry.score && row.absent === entry.absent))) {
      notice.value = '已核对，服务器记录与本次提交一致。'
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
    <div
      v-if="loading && !hasData"
      class="space-y-1.5 rounded-lg border border-default p-2"
      aria-busy="true"
      :aria-label="s('正在加载成绩单')"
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

    <template v-else-if="exam">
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
        {{ exam.name }} · {{ exam.className ?? '—' }}
        <span v-if="exam.subjectName"> · {{ exam.subjectName }}</span>
        · {{ s('满分 {score}', { score: exam.fullScore }) }} · {{ s(exam.status === 'draft' ? '草稿' : '已发布') }}
      </p>

      <div
        v-if="editable"
        class="mb-1.5"
      >
        <UButton
          color="primary"
          size="xs"
          icon="i-lucide-save"
          :loading="saving"
          :disabled="!writable"
          @click="save"
        >
          {{ s('保存成绩') }}
        </UButton>
      </div>

      <p
        v-if="actionError"
        class="mb-1 text-xs text-error"
      >
        {{ s(actionError) }}
      </p>
      <p
        v-if="noticeText"
        class="mb-1 text-[11px] text-emerald-600 dark:text-emerald-400"
      >
        {{ noticeText }}
      </p>

      <div class="overflow-hidden rounded-lg border border-default">
        <div
          v-for="row in rows"
          :key="row.studentId"
          class="flex items-center gap-2 border-b border-default/60 px-2.5 py-1.5 last:border-b-0"
        >
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs text-highlighted">
              {{ row.studentName }}
              <span class="text-muted">· {{ row.studentNo }}</span>
            </p>
          </div>
          <template v-if="editable">
            <input
              v-model="drafts[row.studentId]!.score"
              type="number"
              min="0"
              :max="exam.fullScore"
              step="0.5"
              :disabled="!writable || drafts[row.studentId]!.absent"
              class="h-7 w-20 rounded-md border border-default bg-default px-1.5 text-xs text-highlighted outline-none focus:border-primary disabled:opacity-50"
              :aria-label="s('{name} 的分数', { name: row.studentName })"
            >
            <label class="flex items-center gap-1 text-[11px] text-toned">
              <input
                v-model="drafts[row.studentId]!.absent"
                :disabled="!writable"
                type="checkbox"
                class="size-3.5 rounded border-default"
              >
              {{ s('缺考') }}
            </label>
          </template>
          <span
            v-else
            class="text-xs text-toned"
          >
            {{ row.absent ? s('缺考') : row.score ?? s('未录入') }}
          </span>
        </div>
      </div>
    </template>
  </div>
</template>
