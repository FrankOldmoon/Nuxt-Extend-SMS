<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-finance' })

const { s, dateLocale } = useSmsLocale()

const requestFetch = useRequestFetch()
const ssrUser = useAuth().user
const ssrRoute = useRoute()

interface InvoiceRow {
  id: number
  studentId: number
  studentName: string | null
  studentNo: string | null
  feeItemId: number
  feeName: string | null
  amount: number
  discount: number
  payable: number
  credited: number
  paid: number
  status: string
  dueDate: string | null
}

interface PaymentRow {
  id: number
  invoiceId: number
  studentId: number
  studentName: string | null
  studentNo: string | null
  feeName: string | null
  amount: number
  method: string
  reference: string | null
  paidAt: string
}

interface ReconciliationRow {
  id: number
  periodStart: string
  periodEnd: string
  method: string | null
  status: string
  paymentCount: number
  totalAmount: number
  notes: string | null
  confirmedAt: string | null
  createdAt: string
}

const PAYMENT_METHODS = computed(() => ([
  { label: s('现金'), value: 'cash' },
  { label: s('转账'), value: 'transfer' },
  { label: s('微信'), value: 'wechat' },
  { label: s('支付宝'), value: 'alipay' },
  { label: s('其他'), value: 'other' }
]))
const METHOD_LABELS = computed(() => (Object.fromEntries(PAYMENT_METHODS.value.map(item => [item.value, item.label]))))
const INVOICE_STATUS = computed<Record<string, { label: string, color: 'primary' | 'neutral' | 'success' | 'warning' | 'error' }>>(() => ({
  unpaid: { label: s('未缴'), color: 'error' },
  partial: { label: s('部分缴'), color: 'warning' },
  paid: { label: s('已缴清'), color: 'success' },
  void: { label: s('已作废'), color: 'neutral' }
}))

useHead(() => ({ title: s('SMS 财务对账') }))

const { can } = useSmsPermission()
const canWrite = computed(() => can('finance', 'update'))

const invoices = ref<InvoiceRow[]>([])
const payments = ref<PaymentRow[]>([])
const reconciliations = ref<ReconciliationRow[]>([])
const invoiceStatus = ref('unpaid')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const message = ref('')

const selectedInvoice = ref<InvoiceRow | null>(null)
const paymentForm = reactive({ amount: '', method: 'cash', reference: '' })

const reconciliationForm = reactive({
  periodStart: '',
  periodEnd: '',
  method: '',
  notes: ''
})

const today = new Date()

function localDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

function money(value: number): string {
  return `¥${value.toFixed(2)}`
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(dateLocale.value, { hour12: false, timeZone: 'Asia/Shanghai' })
}

function errorText(value: unknown): string {
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const direct = (value as { message?: unknown }).message
    if (typeof direct === 'string') return direct
  }
  return s('操作失败，请稍后重试')
}

function outstanding(row: InvoiceRow): number {
  return Math.max(0, Math.round((row.payable - row.paid) * 100) / 100)
}

function openPayment(row: InvoiceRow): void {
  selectedInvoice.value = row
  paymentForm.amount = outstanding(row).toFixed(2)
  paymentForm.method = 'cash'
  paymentForm.reference = ''
}

async function loadInvoices(): Promise<void> {
  try {
    invoices.value = await requestFetch<InvoiceRow[]>('/api/modules/sms/invoices', {
      query: {
        status: invoiceStatus.value || undefined,
        limit: 200
      }
    })
  } catch (value) {
    error.value = errorText(value)
    invoices.value = []
  }
}

async function loadPayments(): Promise<void> {
  try {
    payments.value = await requestFetch<PaymentRow[]>('/api/modules/sms/payments', {
      query: { limit: 100 }
    })
  } catch (value) {
    error.value = errorText(value)
    payments.value = []
  }
}

async function loadReconciliations(): Promise<void> {
  try {
    reconciliations.value = await requestFetch<ReconciliationRow[]>('/api/modules/sms/reconciliations', {
      query: { limit: 100 }
    })
  } catch (value) {
    error.value = errorText(value)
    reconciliations.value = []
  }
}

async function refresh(): Promise<void> {
  loading.value = true
  error.value = ''
  await Promise.all([loadInvoices(), loadPayments(), loadReconciliations()])
  loading.value = false
}

async function submitPayment(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!selectedInvoice.value) return
  const amount = Number(paymentForm.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    error.value = s('缴费金额必须大于 0')
    return
  }
  saving.value = true
  try {
    await requestFetch('/api/modules/sms/payments', {
      method: 'POST',
      body: {
        invoiceId: selectedInvoice.value.id,
        amount,
        method: paymentForm.method,
        reference: paymentForm.reference.trim() || undefined
      }
    })
    message.value = s('缴费已登记')
    invoiceStatus.value = ''
    selectedInvoice.value = null
    await Promise.all([loadInvoices(), loadPayments()])
  } catch (value) {
    error.value = errorText(value)
  } finally {
    saving.value = false
  }
}

async function createReconciliation(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!reconciliationForm.periodStart || !reconciliationForm.periodEnd) {
    error.value = s('请选择对账区间')
    return
  }
  saving.value = true
  try {
    const row = await requestFetch<ReconciliationRow>('/api/modules/sms/reconciliations', {
      method: 'POST',
      body: {
        periodStart: reconciliationForm.periodStart,
        periodEnd: reconciliationForm.periodEnd,
        method: reconciliationForm.method || undefined,
        notes: reconciliationForm.notes.trim() || undefined
      }
    })
    message.value = s('已生成对账批次：{p0} 笔，合计 {p1}', { p0: row.paymentCount, p1: money(row.totalAmount) })
    reconciliationForm.notes = ''
    await loadReconciliations()
  } catch (value) {
    error.value = errorText(value)
  } finally {
    saving.value = false
  }
}

async function confirmReconciliation(row: ReconciliationRow): Promise<void> {
  error.value = ''
  message.value = ''
  try {
    await requestFetch('/api/modules/sms/reconciliations/confirm', {
      method: 'POST',
      body: { reconciliationId: row.id }
    })
    message.value = s('对账批次 #{p0} 已确认', { p0: row.id })
    await loadReconciliations()
  } catch (value) {
    error.value = errorText(value)
  }
}

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:finance/index:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}`,
  async () => {
    reconciliationForm.periodEnd = localDate(today)
    reconciliationForm.periodStart = `${reconciliationForm.periodEnd.slice(0, 7)}-01`
    await refresh()
    return {
      invoices: invoices.value,
      payments: payments.value,
      reconciliations: reconciliations.value,
      error: error.value,
      periodStart: reconciliationForm.periodStart,
      periodEnd: reconciliationForm.periodEnd
    }
  }
)
if (initialState.value) {
  invoices.value = initialState.value.invoices
  payments.value = initialState.value.payments
  reconciliations.value = initialState.value.reconciliations
  error.value = initialState.value.error
  reconciliationForm.periodStart = initialState.value.periodStart
  reconciliationForm.periodEnd = initialState.value.periodEnd
}

watch(invoiceStatus, () => void loadInvoices())
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-6xl space-y-4">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('财务对账') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('线下缴费登记与对账批次；本模块不接真实支付网关，流水号由收费人手工录入。') }}
          </p>
        </div>
        <UButton
          size="xs"
          variant="ghost"
          icon="i-lucide-refresh-cw"
          :loading="loading"
          @click="refresh()"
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
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-medium text-highlighted">
            {{ s('应收账单') }}
          </h2>
          <USelect
            :model-value="invoiceStatus || '__all__'"
            :items="[
              { label: s('未缴'), value: 'unpaid' },
              { label: s('部分缴'), value: 'partial' },
              { label: s('已缴清'), value: 'paid' },
              { label: s('已作废'), value: 'void' },
              { label: s('全部状态'), value: '__all__' }
            ]"
            value-key="value"
            class="w-40"
            @update:model-value="invoiceStatus = $event === '__all__' ? '' : String($event)"
          />
        </div>

        <div
          v-if="selectedInvoice"
          class="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3"
        >
          <p class="text-xs text-muted">
            {{ s('为') }}
            <span class="text-highlighted">{{ selectedInvoice.studentName ?? `#${selectedInvoice.studentId}` }}</span>
            {{ s('登记缴费 · 应收') }} {{ money(selectedInvoice.payable) }} {{ s('· 未缴') }} {{ money(outstanding(selectedInvoice)) }}
          </p>
          <div class="grid gap-2 sm:grid-cols-4">
            <label class="space-y-1 text-xs text-muted">
              <span>{{ s('金额 *') }}</span>
              <UInput
                v-model="paymentForm.amount"
                type="number"
                min="0.01"
                step="0.01"
                class="w-full"
              />
            </label>
            <label class="space-y-1 text-xs text-muted">
              <span>{{ s('方式') }}</span>
              <USelect
                v-model="paymentForm.method"
                :items="PAYMENT_METHODS"
                value-key="value"
              />
            </label>
            <label class="space-y-1 text-xs text-muted">
              <span>{{ s('流水号') }}</span>
              <UInput
                v-model="paymentForm.reference"
                :placeholder="s('可选')"
                class="w-full"
              />
            </label>
            <div class="flex items-end gap-2">
              <UButton
                :loading="saving"
                icon="i-lucide-check"
                @click="submitPayment()"
              >
                {{ s('确认收款') }}
              </UButton>
              <UButton
                variant="ghost"
                color="neutral"
                @click="selectedInvoice = null"
              >
                {{ s('取消') }}
              </UButton>
            </div>
          </div>
        </div>

        <div
          v-if="invoices.length === 0"
          class="rounded-lg border border-dashed border-default px-3 py-4 text-center text-xs text-muted"
        >
          {{ s('当前筛选条件下暂无账单') }}
        </div>
        <div
          v-else
          class="overflow-x-auto rounded-lg border border-default"
        >
          <DashboardBusinessTable
            :items="invoices"
            :fields="[{ key: 'studentName', label: s('学生'), type: 'text' }, { key: 'feeName', label: s('收费项'), type: 'text' }, { key: 'payable', label: s('应收'), type: 'number' }, { key: 'paid', label: s('已收'), type: 'number' }, { key: 'status', label: s('状态'), type: 'text' }]"
          >
            <template #table-studentName="{ item: row }">
              <div class="px-3 py-2">
                <p class="text-highlighted">
                  {{ row.studentName ?? `#${row.studentId}` }}
                </p>
                <p class="font-mono text-xs text-muted">
                  {{ row.studentNo ?? '—' }}
                </p>
              </div>
            </template>
            <template #table-feeName="{ item: row }">
              <div class="px-3 py-2 text-toned">
                {{ row.feeName ?? `#${row.feeItemId}` }}
                <p class="text-xs text-muted">
                  {{ s('到期') }} {{ row.dueDate ?? s('未设置') }}
                </p>
              </div>
            </template>
            <template #table-payable="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ money(row.payable) }}
                <p
                  v-if="row.credited > 0"
                  class="text-xs text-muted"
                >
                  {{ s('退费减免') }} {{ money(row.credited) }}
                </p>
              </div>
            </template>
            <template #table-paid="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ money(row.paid) }}
              </div>
            </template>
            <template #table-status="{ item: row }">
              <div class="px-3 py-2">
                <UBadge
                  :color="INVOICE_STATUS[row.status]?.color ?? 'neutral'"
                  variant="soft"
                  size="sm"
                >
                  {{ INVOICE_STATUS[row.status]?.label ?? row.status }}
                </UBadge>
              </div>
            </template>
            <template #table-actions="{ item: row }">
              <div class="px-3 py-2">
                <UButton
                  v-if="canWrite && row.status !== 'paid' && row.status !== 'void'"
                  size="xs"
                  variant="soft"
                  icon="i-lucide-wallet"
                  @click="openPayment(row)"
                >
                  {{ s('登记缴费') }}
                </UButton>
                <span
                  v-else
                  class="text-xs text-muted"
                >—</span>
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-medium text-highlighted">
            {{ s('对账批次') }}
          </h2>
          <span class="text-xs text-muted">
            {{ s('按业务日期统计已登记收款，确认后留痕') }}
          </span>
        </div>

        <div
          v-if="canWrite"
          class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('开始日期 *') }}</span>
            <UInput
              v-model="reconciliationForm.periodStart"
              type="date"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('结束日期 *') }}</span>
            <UInput
              v-model="reconciliationForm.periodEnd"
              type="date"
              class="w-full"
            />
          </label>
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('支付方式') }}</span>
            <USelect
              :model-value="reconciliationForm.method || '__all__'"
              :items="[{ label: s('全部方式'), value: '__all__' }, ...PAYMENT_METHODS]"
              value-key="value"
              @update:model-value="reconciliationForm.method = $event === '__all__' ? '' : String($event)"
            />
          </label>
          <label class="space-y-1 text-xs text-muted lg:col-span-1">
            <span>{{ s('备注') }}</span>
            <UInput
              v-model="reconciliationForm.notes"
              :placeholder="s('可选')"
              class="w-full"
            />
          </label>
          <div class="flex items-end">
            <UButton
              class="w-full"
              :loading="saving"
              icon="i-lucide-file-check"
              @click="createReconciliation()"
            >
              {{ s('生成批次') }}
            </UButton>
          </div>
        </div>

        <div
          v-if="reconciliations.length === 0"
          class="rounded-lg border border-dashed border-default px-3 py-4 text-center text-xs text-muted"
        >
          {{ s('暂无对账批次') }}
        </div>
        <div
          v-else
          class="overflow-x-auto rounded-lg border border-default"
        >
          <DashboardBusinessTable
            :items="reconciliations"
            :fields="[{ key: 'periodStart', label: s('区间'), type: 'text' }, { key: 'method', label: s('方式'), type: 'text' }, { key: 'paymentCount', label: s('笔数'), type: 'number' }, { key: 'totalAmount', label: s('合计'), type: 'number' }, { key: 'status', label: s('状态'), type: 'text' }]"
          >
            <template #table-periodStart="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.periodStart }} ~ {{ row.periodEnd }}
                <p
                  v-if="row.notes"
                  class="text-muted"
                >
                  {{ row.notes }}
                </p>
              </div>
            </template>
            <template #table-method="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.method ? METHOD_LABELS[row.method] ?? row.method : s('全部方式') }}
              </div>
            </template>
            <template #table-paymentCount="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.paymentCount }}
              </div>
            </template>
            <template #table-totalAmount="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ money(row.totalAmount) }}
              </div>
            </template>
            <template #table-status="{ item: row }">
              <div class="px-3 py-2">
                <UBadge
                  :color="row.status === 'confirmed' ? 'success' : 'warning'"
                  variant="soft"
                  size="sm"
                >
                  {{ row.status === 'confirmed' ? s('已确认') : s('草稿') }}
                </UBadge>
                <p
                  v-if="row.confirmedAt"
                  class="mt-1 text-[11px] text-muted"
                >
                  {{ formatTime(row.confirmedAt) }}
                </p>
              </div>
            </template>
            <template #table-actions="{ item: row }">
              <div class="px-3 py-2">
                <UButton
                  v-if="canWrite && row.status === 'draft'"
                  size="xs"
                  variant="soft"
                  icon="i-lucide-lock"
                  @click="confirmReconciliation(row)"
                >
                  {{ s('确认对账') }}
                </UButton>
                <span
                  v-else
                  class="text-xs text-muted"
                >—</span>
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>

      <section class="space-y-2">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('最近收款') }}
        </h2>
        <div
          v-if="payments.length === 0"
          class="rounded-xl border border-default bg-default p-6 text-center text-sm text-muted"
        >
          {{ s('暂无收款记录') }}
        </div>
        <div
          v-else
          class="overflow-x-auto rounded-xl border border-default"
        >
          <DashboardBusinessTable
            :items="payments"
            :fields="[{ key: 'paidAt', label: s('时间'), type: 'text' }, { key: 'studentName', label: s('学生'), type: 'text' }, { key: 'feeName', label: s('收费项'), type: 'text' }, { key: 'amount', label: s('金额'), type: 'number' }, { key: 'method', label: s('方式'), type: 'text' }, { key: 'reference', label: s('流水号'), type: 'text' }]"
          >
            <template #table-paidAt="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ formatTime(row.paidAt) }}
              </div>
            </template>
            <template #table-studentName="{ item: row }">
              <div class="px-3 py-2">
                <p class="text-highlighted">
                  {{ row.studentName ?? `#${row.studentId}` }}
                </p>
                <p class="font-mono text-xs text-muted">
                  {{ row.studentNo ?? '—' }}
                </p>
              </div>
            </template>
            <template #table-feeName="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.feeName ?? `#${row.invoiceId}` }}
              </div>
            </template>
            <template #table-amount="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ money(row.amount) }}
              </div>
            </template>
            <template #table-method="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ METHOD_LABELS[row.method] ?? row.method }}
              </div>
            </template>
            <template #table-reference="{ item: row }">
              <div class="px-3 py-2 font-mono text-xs text-muted">
                {{ row.reference ?? '—' }}
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>
    </div>
  </div>
</template>
