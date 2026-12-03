<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-approvals' })

const { s, dateLocale } = useSmsLocale()
const localePath = useLocalePath()

type InboxStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

interface ApprovalItem {
  kind: 'leave' | 'refund'
  taskId: number | null
  subjectId: number
  step: number
  title: string
  refundSettlement?: string | null
  assigneeUserId: number | null
  dueAt: string | null
  overdue: boolean
  status: InboxStatus
  comment: string | null
  decidedAt: string | null
  link: string
}

useHead(() => ({ title: s('SMS 审批收件箱') }))

const kind = ref<'all' | 'leave' | 'refund'>('all')
const status = ref<'pending' | 'approved' | 'rejected' | 'cancelled' | 'all'>('pending')
const query = computed(() => ({
  kind: kind.value === 'all' ? undefined : kind.value,
  status: status.value,
  limit: 100
}))

const ssrUser = useAuth().user
const { data, pending, error, refresh } = await useFetch<ApprovalItem[]>('/api/modules/sms/approvals', {
  key: computed(() => `sms:approvals:${ssrUser.value?.id ?? 'anonymous'}:${kind.value}:${status.value}`),
  query
})

const selected = ref<string[]>([])
const comment = ref('')
const refundSettlement = ref('')
const REFUND_SETTLEMENTS = computed(() => ([
  { label: s('请选择退费账务处理'), value: '__choose__' },
  { label: s('取消/减免等额费用（不增加欠费）'), value: 'reduce_fee' },
  { label: s('仅退回款项（费用仍需缴纳）'), value: 'return_payment' }
]))
const submitting = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const detail = ref<ApprovalItem | null>(null)
const now = useState(`sms:approvals-clock:${ssrUser.value?.id ?? 'anonymous'}`, () => Date.now())

let ticker: ReturnType<typeof setInterval> | null = null

const statusOptions = computed(() => ([
  { label: s('待办'), value: 'pending' },
  { label: s('已通过'), value: 'approved' },
  { label: s('已驳回'), value: 'rejected' },
  { label: s('已取消'), value: 'cancelled' },
  { label: s('全部'), value: 'all' }
]))

const STATUS_LABELS = computed<Record<string, string>>(() => ({
  pending: s('待办'),
  approved: s('已通过'),
  rejected: s('已驳回'),
  cancelled: s('已取消')
}))

function itemKey(item: ApprovalItem): string {
  return `${item.kind}-${item.subjectId}`
}

const selectableItems = computed(() => (data.value ?? []).filter(item => item.status === 'pending'))
const selectedItems = computed(() => selectableItems.value.filter(item => selected.value.includes(itemKey(item))))
const allSelected = computed(() => selectableItems.value.length > 0
  && selectableItems.value.every(item => selected.value.includes(itemKey(item))))

function toggleAll(): void {
  selected.value = allSelected.value ? [] : selectableItems.value.map(itemKey)
}

function toggle(item: ApprovalItem): void {
  if (item.status !== 'pending') return
  const key = itemKey(item)
  selected.value = selected.value.includes(key)
    ? selected.value.filter(value => value !== key)
    : [...selected.value, key]
}

function switchKind(value: 'all' | 'leave' | 'refund'): void {
  kind.value = value
  selected.value = []
}

async function decide(decision: 'approve' | 'reject'): Promise<void> {
  actionError.value = ''
  actionMessage.value = ''
  if (selectedItems.value.length === 0) {
    actionError.value = s('请先选择待办审批')
    return
  }
  if (decision === 'approve' && selectedItems.value.some(item => item.kind === 'refund') && !refundSettlement.value) {
    actionError.value = s('请先选择退费账务处理方式；所选退费将按同一种方式处理')
    return
  }
  submitting.value = true
  try {
    const result = await $fetch<{ total: number, succeeded: number, failed: number, results: Array<{ ok: boolean, message?: string }> }>(
      '/api/modules/sms/approvals/decide',
      {
        method: 'POST',
        body: {
          decision,
          refundSettlement: refundSettlement.value || undefined,
          comment: comment.value || undefined,
          items: selectedItems.value.map(item => ({ kind: item.kind, subjectId: item.subjectId }))
        }
      }
    )
    actionMessage.value = s('已提交 {p0} 条：成功 {p1}，失败 {p2}', { p0: result.total, p1: result.succeeded, p2: result.failed })
    const failed = result.results.filter(item => !item.ok && item.message)
    if (failed.length > 0) {
      actionError.value = failed.slice(0, 3).map(item => item.message).join('；')
    }
    selected.value = []
    comment.value = ''
    refundSettlement.value = ''
    await refresh()
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : s('审批提交失败')
  } finally {
    submitting.value = false
  }
}

function formatRemaining(dueAt: string | null): { text: string, overdue: boolean } {
  if (!dueAt) return { text: s('未设置 SLA'), overdue: false }
  const diff = new Date(dueAt).getTime() - now.value
  const overdue = diff < 0
  const absolute = Math.abs(diff)
  const hours = Math.floor(absolute / 3_600_000)
  const minutes = Math.floor((absolute % 3_600_000) / 60_000)
  const value = hours > 0 ? s('{p0} 小时 {p1} 分', { p0: hours, p1: minutes }) : s('{p0} 分', { p0: minutes })
  return { text: overdue ? s('已超时 {p0}', { p0: value }) : s('剩余 {p0}', { p0: value }), overdue }
}

function openInChat(item: ApprovalItem): void {
  const prompt = item.kind === 'leave'
    ? s('打开请假审批任务 #{p0}，帮我确认是否通过。', { p0: item.subjectId })
    : s('打开退费审批任务 #{p0}，帮我核对金额后审批。', { p0: item.subjectId })
  void navigateTo({ path: localePath('/sms/chat'), query: { prompt } })
}

onMounted(() => {
  now.value = Date.now()
  ticker = setInterval(() => {
    now.value = Date.now()
  }, 60_000)
})
onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker)
})
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-4xl space-y-4">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('审批收件箱') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('请假与退费统一入口；已选 {p0} 条待办。', { p0: selectedItems.length }) }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <UButton
            v-for="option in [{ value: 'all', label: s('全部') }, { value: 'leave', label: s('请假') }, { value: 'refund', label: s('退费') }] as const"
            :key="option.value"
            size="xs"
            :variant="kind === option.value ? 'solid' : 'soft'"
            @click="switchKind(option.value)"
          >
            {{ option.label }}
          </UButton>
          <UButton
            size="xs"
            variant="ghost"
            icon="i-lucide-refresh-cw"
            :loading="pending"
            @click="refresh()"
          >
            {{ s('刷新') }}
          </UButton>
        </div>
      </header>

      <USelect
        v-model="status"
        :items="statusOptions"
        value-key="value"
        class="w-36"
        @update:model-value="selected = []"
      />

      <p
        v-if="error"
        class="rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
      >
        {{ s('审批收件箱加载失败，请稍后重试。') }}
      </p>

      <div
        v-if="status === 'pending' && selectableItems.length > 0"
        class="flex flex-wrap items-center gap-2 rounded-xl border border-default bg-elevated/40 p-3"
      >
        <UButton
          size="xs"
          variant="soft"
          @click="toggleAll()"
        >
          {{ allSelected ? s('取消全选') : s('全选待办') }}
        </UButton>
        <UInput
          v-model="comment"
          :placeholder="s('审批意见（可选）')"
          class="min-w-48 flex-1"
        />
        <USelect
          v-if="selectedItems.some(item => item.kind === 'refund')"
          :model-value="refundSettlement || '__choose__'"
          :items="REFUND_SETTLEMENTS"
          :aria-label="s('退费账务处理')"
          class="min-w-64"
          @update:model-value="refundSettlement = $event === '__choose__' ? '' : String($event)"
        />
        <UButton
          size="xs"
          color="success"
          icon="i-lucide-check"
          :loading="submitting"
          :disabled="selectedItems.length === 0"
          @click="decide('approve')"
        >
          {{ s('批量同意') }}
        </UButton>
        <UButton
          size="xs"
          color="error"
          icon="i-lucide-x"
          :loading="submitting"
          :disabled="selectedItems.length === 0"
          @click="decide('reject')"
        >
          {{ s('批量驳回') }}
        </UButton>
      </div>

      <p
        v-if="actionError"
        class="rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
      >
        {{ actionError }}
      </p>
      <p
        v-if="actionMessage"
        class="rounded-lg border border-success/40 bg-success/10 p-3 text-xs text-success"
      >
        {{ actionMessage }}
      </p>

      <p
        v-if="!pending && (data?.length ?? 0) === 0"
        class="rounded-xl border border-default bg-default p-6 text-center text-sm text-muted"
      >
        {{ s('当前筛选下没有审批记录') }}
      </p>

      <ul class="space-y-2">
        <li
          v-for="item in data ?? []"
          :key="itemKey(item)"
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-default bg-default p-4"
          :class="selected.includes(itemKey(item)) ? 'border-primary/50' : ''"
        >
          <div class="flex min-w-0 items-start gap-3">
            <input
              v-if="item.status === 'pending'"
              type="checkbox"
              class="mt-1"
              :checked="selected.includes(itemKey(item))"
              :aria-label="s('选择 {p0}', { p0: item.title })"
              @change="toggle(item)"
            >
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <UBadge
                  :color="item.kind === 'leave' ? 'primary' : 'warning'"
                  variant="soft"
                  size="sm"
                >
                  {{ item.kind === 'leave' ? s('请假') : s('退费') }}
                </UBadge>
                <UBadge
                  :color="item.status === 'pending' ? 'neutral' : item.status === 'approved' ? 'success' : 'error'"
                  variant="soft"
                  size="sm"
                >
                  {{ STATUS_LABELS[item.status] }}
                </UBadge>
                <UBadge
                  v-if="item.status === 'pending' && formatRemaining(item.dueAt).overdue"
                  color="error"
                  variant="soft"
                  size="sm"
                >
                  {{ formatRemaining(item.dueAt).text }}
                </UBadge>
              </div>
              <p class="mt-2 truncate text-sm text-highlighted">
                {{ item.title }}
              </p>
              <p
                v-if="item.kind === 'refund' && item.status === 'approved'"
                class="mt-1 text-xs text-muted"
              >
                {{ item.refundSettlement === 'reduce_fee' ? s('已取消/减免等额费用，不增加欠费') : item.refundSettlement === 'return_payment' ? s('仅退回款项，费用仍需缴纳') : s('历史退费：沿用原账务处理') }}
              </p>
              <p class="mt-1 text-xs text-muted">
                {{ s('第 {p0} 步 · 截止 {p1}', { p0: item.step, p1: item.dueAt ? new Date(item.dueAt).toLocaleString(dateLocale, { timeZone: 'Asia/Shanghai', hour12: false }) : s('未设置') }) }}
                <template v-if="item.status === 'pending'">
                  · {{ formatRemaining(item.dueAt).text }}
                </template>
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <UButton
              size="xs"
              variant="ghost"
              icon="i-lucide-eye"
              @click="detail = item"
            >
              {{ s('详情') }}
            </UButton>
            <UButton
              v-if="item.status === 'pending'"
              size="xs"
              variant="soft"
              icon="i-lucide-message-square"
              @click="openInChat(item)"
            >
              {{ s('去处理') }}
            </UButton>
          </div>
        </li>
      </ul>
    </div>

    <Teleport to="body">
      <div
        v-if="detail"
        class="fixed inset-0 z-50 flex justify-end bg-black/40"
        @click.self="detail = null"
      >
        <aside class="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-default bg-default p-4">
          <header class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-highlighted">
              {{ s('审批详情') }}
            </h2>
            <UButton
              size="xs"
              variant="ghost"
              icon="i-lucide-x"
              :aria-label="s('关闭')"
              @click="detail = null"
            />
          </header>
          <dl class="mt-4 space-y-3 text-sm">
            <div>
              <dt class="text-xs text-muted">
                {{ s('标题') }}
              </dt>
              <dd class="mt-0.5 text-highlighted">
                {{ detail.title }}
              </dd>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <dt class="text-xs text-muted">
                  {{ s('类型') }}
                </dt>
                <dd class="mt-0.5">
                  {{ detail.kind === 'leave' ? s('请假') : s('退费') }}
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">
                  {{ s('状态') }}
                </dt>
                <dd class="mt-0.5">
                  {{ STATUS_LABELS[detail.status] }}
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">
                  {{ s('步骤') }}
                </dt>
                <dd class="mt-0.5">
                  {{ detail.step }}
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">
                  SLA
                </dt>
                <dd
                  class="mt-0.5"
                  :class="formatRemaining(detail.dueAt).overdue && detail.status === 'pending' ? 'text-error' : ''"
                >
                  {{ formatRemaining(detail.dueAt).text }}
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">
                  {{ s('截止时间') }}
                </dt>
                <dd class="mt-0.5">
                  {{ detail.dueAt ? new Date(detail.dueAt).toLocaleString(dateLocale, { timeZone: 'Asia/Shanghai', hour12: false }) : '—' }}
                </dd>
              </div>
              <div>
                <dt class="text-xs text-muted">
                  {{ s('审批时间') }}
                </dt>
                <dd class="mt-0.5">
                  {{ detail.decidedAt ? new Date(detail.decidedAt).toLocaleString(dateLocale, { timeZone: 'Asia/Shanghai', hour12: false }) : '—' }}
                </dd>
              </div>
            </div>
            <div>
              <dt class="text-xs text-muted">
                {{ s('审批意见') }}
              </dt>
              <dd class="mt-0.5 text-toned">
                {{ detail.comment || '—' }}
              </dd>
            </div>
          </dl>
          <div class="mt-auto pt-6">
            <UButton
              block
              variant="soft"
              icon="i-lucide-message-square"
              @click="openInChat(detail)"
            >
              {{ s('去聊天处理') }}
            </UButton>
          </div>
        </aside>
      </div>
    </Teleport>
  </div>
</template>
