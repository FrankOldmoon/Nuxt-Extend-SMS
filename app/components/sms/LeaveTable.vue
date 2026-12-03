<script setup lang="ts">
import { createCrudMutation, isCrudOutcomeUnknown } from '~/utils/crudMutation'
import type { SmsToolTable } from '../../composables/useSmsChat'

/**
 * Chat component `sms.leave-table`.
 *
 * Rows are loaded from the permission-checked module API; the model can only
 * pass a status filter and a page size. Approve/reject buttons are shown only
 * when the viewer holds `sms.leave.approve`.
 */
type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

interface LeaveRow {
  id: number
  studentId: number | null
  studentName: string | null
  studentNo: string | null
  className: string | null
  type: string
  startAt: string
  endAt: string
  days: number
  reason: string | null
  status: LeaveStatus
  decisionNote: string | null
}

const props = defineProps<{
  status?: LeaveStatus
  limit?: number
  type?: string
  studentId?: number
}>()

const { user } = useAuth()
const requestFetch = useRequestFetch()
const { s } = useSmsLocale()
const canApprove = computed(() => {
  const permissions = user.value?.role?.permissions ?? []
  return user.value?.role?.name === 'admin'
    || permissions.includes('*')
    || permissions.includes('sms.leave.approve')
    || permissions.includes('sms:update')
})

const rows = ref<LeaveRow[]>([])
const status = ref<LeaveStatus | ''>(props.status ?? '')
const search = ref('')
const selected = ref<LeaveRow | null>(null)
const deciding = ref(false)
const decideError = ref('')
const notice = ref('')

const TYPE_LABELS: Record<string, string> = { sick: '病假', personal: '事假', other: '其他' }
const STATUS_LABELS: Record<LeaveStatus, string> = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  cancelled: '已撤销'
}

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
  if (statusOf(value) === 403) return '没有权限查看请假列表，请在 Apps 中确认角色权限。'
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const message = (value as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return '加载请假列表失败'
}

function formatDate(value: string | null): string {
  return value ? value.slice(0, 10) : '—'
}

const leaveQuery = () => ({ status: status.value || undefined, type: props.type, studentId: props.studentId, limit: props.limit ?? 50 })
function fetchLeaves(query = leaveQuery(), signal?: AbortSignal) {
  return requestFetch<LeaveRow[]>('/api/modules/sms/leave', {
    query, signal
  })
}

function applyLeaves(data: LeaveRow[]) {
  rows.value = data
  if (selected.value) {
    selected.value = rows.value.find(row => row.id === selected.value?.id) ?? null
  }
}

const initial = await useSmsCardData('leave', () => fetchLeaves(), leaveQuery())
rows.value = initial.data.value ?? []
const { loading, error, hasData, scopeMatches, canAct, refresh: load } = useSmsCardRefresh(leaveQuery, {
  request: fetchLeaves, apply: applyLeaves, errorMessage,
  initialData: !!initial.data.value,
  initialError: initial.error.value ? errorMessage(initial.error.value) : ''
})

watch(() => props.status, (value) => {
  status.value = value ?? ''
})

const filtered = computed(() => {
  const query = search.value.trim()
  if (!query) return rows.value
  return rows.value.filter(row =>
    (row.studentName ?? '').includes(query) || (row.studentNo ?? '').includes(query)
  )
})

const table = computed<SmsToolTable>(() => ({
  columns: [
    { key: 'studentName', label: s('学生') },
    { key: 'className', label: s('班级') },
    { key: 'type', label: s('类型') },
    { key: 'startAt', label: s('开始') },
    { key: 'endAt', label: s('结束') },
    { key: 'days', label: s('天数'), format: 'number' },
    { key: 'status', label: s('状态') },
    { key: 'reason', label: s('事由') }
  ],
  rows: filtered.value.map(row => ({
    ...row,
    type: s(TYPE_LABELS[row.type] ?? row.type),
    status: s(STATUS_LABELS[row.status] ?? row.status)
  })) as unknown as Array<Record<string, unknown>>,
  total: filtered.value.length
}))

function openDetail(row: Record<string, unknown>): void {
  selected.value = rows.value.find(item => item.id === Number(row.id)) ?? null
  decideError.value = ''
  notice.value = ''
}

async function decide(decision: 'approve' | 'reject'): Promise<void> {
  if (!selected.value || !canApprove.value || !canAct.value || deciding.value) return
  decideError.value = ''
  if (decision === 'reject') {
    const comment = window.prompt(s('请输入驳回原因（必填）'), '')
    if (comment === null) return
    if (!comment.trim()) {
      decideError.value = '驳回必须填写原因'
      return
    }
    await submitDecision(decision, comment.trim())
    return
  }
  await submitDecision(decision, undefined)
}

async function submitDecision(decision: 'approve' | 'reject', comment?: string): Promise<void> {
  if (!selected.value || !canApprove.value || !canAct.value || deciding.value) return
  const savedScope = JSON.stringify(leaveQuery())
  const leaveId = selected.value.id
  deciding.value = true
  decideError.value = ''
  try {
    const result = await createCrudMutation().run<{ status: LeaveStatus }>(requestFetch, '/api/modules/sms/leave/decide', {
      method: 'POST', receipts: false,
      body: { leaveId, decision, comment }
    })
    if (savedScope !== JSON.stringify(leaveQuery())) return
    if (selected.value?.id === leaveId) {
      selected.value.status = result.status
      if (result.status === 'pending') notice.value = '本步骤已通过，等待下一步审批。'
      else notice.value = result.status === 'approved' ? '已同意，考勤已按审批结果更新' : '已驳回'
    }
    await load()
  } catch (value) {
    if (savedScope !== JSON.stringify(leaveQuery()) || selected.value?.id !== leaveId) return
    if (!isCrudOutcomeUnknown(value)) {
      decideError.value = errorMessage(value)
      return
    }
    decideError.value = '审批结果尚未确认，请核对审批任务后再操作。'
    await load()
  } finally {
    deciding.value = false
  }
}
</script>

<template>
  <div class="mt-2">
    <div class="mb-1.5 flex flex-wrap items-center gap-1.5">
      <input
        v-model="search"
        type="search"
        :placeholder="s('搜索学生姓名或学号')"
        class="h-7 min-w-0 flex-1 rounded-md border border-default bg-default px-2 text-xs text-highlighted outline-none focus:border-primary"
      >
      <select
        v-model="status"
        class="h-7 rounded-md border border-default bg-default px-1.5 text-xs text-toned outline-none focus:border-primary"
        :aria-label="s('请假状态')"
      >
        <option value="">
          {{ s('全部状态') }}
        </option>
        <option value="pending">
          {{ s('待审批') }}
        </option>
        <option value="approved">
          {{ s('已通过') }}
        </option>
        <option value="rejected">
          {{ s('已驳回') }}
        </option>
        <option value="cancelled">
          {{ s('已撤销') }}
        </option>
      </select>
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-refresh-cw"
        :loading="loading"
        @click="load"
      >
        {{ s('刷新') }}
      </UButton>
    </div>

    <div
      v-if="loading && !hasData"
      class="space-y-1.5 rounded-lg border border-default p-2"
      aria-busy="true"
      :aria-label="s('正在加载请假列表')"
    >
      <div
        v-for="n in 3"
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

    <template v-else>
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
          v-if="hasData && !scopeMatches"
          class="ml-1 text-muted"
        >{{ s('当前显示上次查询结果，新范围加载完成前不可修改。') }}</span>
      </div>
      <SmsResultTable
        :table="table"
        link-key="studentName"
        row-clickable
        @row-click="openDetail"
      />

      <div
        v-if="selected"
        class="mt-2 rounded-lg border border-default p-2.5 text-xs"
      >
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="font-medium text-highlighted">
              {{ selected.studentName ?? s('学生 #{id}', { id: selected.studentId }) }}
              <span class="text-muted">· {{ selected.className ?? s('未分班') }}</span>
            </p>
            <p class="mt-0.5 text-muted">
              {{ s(TYPE_LABELS[selected.type] ?? selected.type) }}
              · {{ s('{start} 至 {end}', { start: formatDate(selected.startAt), end: formatDate(selected.endAt) }) }}
              · {{ s('{days} 天', { days: selected.days }) }}
              · {{ s(STATUS_LABELS[selected.status]) }}
            </p>
            <p
              v-if="selected.reason"
              class="mt-1 text-toned"
            >
              {{ s('事由：{reason}', { reason: selected.reason }) }}
            </p>
            <p
              v-if="selected.decisionNote"
              class="mt-1 text-toned"
            >
              {{ s('审批意见：{note}', { note: selected.decisionNote }) }}
            </p>
          </div>
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-x"
            :aria-label="s('关闭详情')"
            @click="selected = null"
          />
        </div>

        <p
          v-if="notice"
          class="mt-1.5 text-emerald-600 dark:text-emerald-400"
        >
          {{ s(notice) }}
        </p>
        <p
          v-if="decideError"
          class="mt-1.5 text-red-600 dark:text-red-400"
        >
          {{ s(decideError) }}
        </p>

        <div
          v-if="canApprove && selected.status === 'pending'"
          class="mt-2 flex gap-1.5"
        >
          <UButton
            color="primary"
            size="xs"
            :loading="deciding"
            :disabled="!canAct || deciding"
            @click="decide('approve')"
          >
            {{ s('同意') }}
          </UButton>
          <UButton
            color="error"
            variant="soft"
            size="xs"
            :disabled="!canAct || deciding"
            @click="decide('reject')"
          >
            {{ s('驳回') }}
          </UButton>
        </div>
      </div>
    </template>
  </div>
</template>
