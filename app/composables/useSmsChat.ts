/**
 * SMS chat history is read during SSR and reused from the Nuxt payload.
 * Business writes remain explicit client actions through the server endpoints.
 */

export interface SmsFormOption {
  label: string
  value: string | number | boolean
}

export interface SmsFormField {
  key: string
  label: string
  type: 'text' | 'textarea' | 'number' | 'select' | 'boolean' | 'date' | 'datetime'
  required?: boolean
  readonly?: boolean
  placeholder?: string
  help?: string
  options?: SmsFormOption[]
  validation?: { min?: number, max?: number, pattern?: string, message?: string }
}

export interface SmsFormDescriptor {
  fields: SmsFormField[]
  submitLabel?: string
  cancelLabel?: string
  layout?: 'single-column' | 'two-column'
}

export interface SmsToolTableColumn {
  key: string
  label: string
  format?: 'text' | 'number' | 'boolean' | 'datetime'
}

/** Fixed table projection declared by the capability (server-owned columns). */
export interface SmsToolTable {
  columns: SmsToolTableColumn[]
  rows: Array<Record<string, unknown>>
  total: number
}

export interface SmsToolCall {
  id: string
  name: string
  title: string
  status: 'success' | 'failure' | 'denied'
  summary?: string
  arguments?: unknown
  error?: string
  table?: SmsToolTable
}

export interface SmsFormUi {
  kind: 'form'
  capabilityId: string
  title: string
  draftId: number
  form: SmsFormDescriptor
  initial?: Record<string, unknown>
  preview?: { summary?: string, warnings?: string[], impact?: number }
}

export interface SmsApprovalCall {
  id: string
  name: string
  title?: string
  riskLevel?: 'low' | 'medium' | 'high'
}

export interface SmsApprovalUi {
  kind: 'approval'
  batchId: string
  calls: SmsApprovalCall[]
}

export interface SmsResultUi {
  recordId?: number
  kind: 'result'
  capabilityId: string
  title: string
  summary: string
}

export interface SmsToolsUi {
  kind: 'tools'
  cards: SmsToolCall[]
}

/** Registered Vue component requested by the model via a ```component block. */
export interface SmsComponentUi {
  kind: 'component'
  component: string
  sourceToolCallId?: string
  version?: string
  props: Record<string, unknown>
}

export type SmsChatUi = SmsFormUi | SmsApprovalUi | SmsResultUi | SmsToolsUi | SmsComponentUi

export interface SmsChatMessage {
  id?: number
  role: 'user' | 'assistant'
  content: string
  toolCalls?: SmsToolCall[]
  ui?: SmsChatUi
}

export interface SmsConversationSummary {
  id: number
  title: string
  status: 'active' | 'archived'
  createdAt: string
  updatedAt: string
}

interface SmsConversationDetail {
  id: number
  title: string
  messages: SmsChatMessage[]
}

interface SmsHistorySnapshot {
  actor: string
  conversationId: number | null
  conversation: SmsConversationDetail | null
}

/** The role grants are part of the key so a changed role cannot reuse old data. */
function useChatActor() {
  const { user } = useAuth()
  const actor = computed(() => JSON.stringify([
    user.value?.id ?? null,
    user.value?.role?.id ?? null,
    [...(user.value?.role?.permissions ?? [])].sort()
  ]))
  return { user, actor }
}

export interface SmsChatResponse {
  conversationId: number
  status: 'completed' | 'pending_confirmation' | 'pending_form' | 'failed'
  message: { role: 'assistant', content: string }
  toolCalls: SmsToolCall[]
  pendingApproval?: { batchId: string, calls: SmsApprovalCall[] }
  ui?: SmsChatUi
  error?: string
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const data = (error as { data?: { message?: unknown } }).data
    if (data && typeof data.message === 'string') return data.message
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return '请求失败，请稍后重试'
}

export function useSmsChat(conversationId?: Ref<number | null>) {
  const requestFetch = useRequestFetch()
  const { user, actor } = useChatActor()
  const requestedId = ref<number | null>(conversationId?.value ?? null)
  const messages = ref<SmsChatMessage[]>([])
  const currentId = ref<number | null>(conversationId?.value ?? null)
  const title = ref('新对话')
  const sending = ref(false)
  const submitting = ref(false)
  const error = ref('')
  const pendingForm = ref<SmsFormUi | null>(null)
  const pendingApproval = ref<SmsApprovalUi | null>(null)
  let revision = 0

  function clearState(): void {
    revision++
    messages.value = []
    currentId.value = requestedId.value
    title.value = '新对话'
    error.value = ''
    pendingForm.value = null
    pendingApproval.value = null
    sending.value = false
    submitting.value = false
  }

  // Clear immediately, before useAsyncData can carry a previous key's value
  // into a new request while the user navigates or changes account.
  watch([actor, requestedId], clearState, { flush: 'sync' })
  if (conversationId) {
    watch(conversationId, (id) => {
      requestedId.value = id
    }, { flush: 'sync' })
  }

  const history = useAsyncData<SmsHistorySnapshot>(
    () => `sms:chat:${actor.value}:${requestedId.value ?? 'new'}`,
    async (_nuxtApp, { signal }) => {
      const scope = actor.value
      const id = requestedId.value
      const conversation = user.value && id
        ? await requestFetch<SmsConversationDetail>(`/api/agent/conversations/${id}`, { signal })
        : null
      return { actor: scope, conversationId: id, conversation }
    }
  )
  const loading = computed(() => history.pending.value || sending.value)

  watch(history.data, (snapshot) => {
    if (!snapshot || snapshot.actor !== actor.value || snapshot.conversationId !== requestedId.value) return
    const conversation = snapshot.conversation
    currentId.value = conversation?.id ?? requestedId.value
    title.value = conversation?.title ?? '新对话'
    messages.value = (conversation?.messages ?? []).map(message => ({
      ...message,
      toolCalls: message.toolCalls ?? undefined,
      ui: message.ui ?? undefined
    }))
    error.value = ''
    restorePending()
  }, { immediate: true, flush: 'sync' })

  watch(history.error, (failure) => {
    if (failure) error.value = errorMessage(failure)
  }, { immediate: true, flush: 'sync' })

  const ready = history.then(() => undefined)

  const latestToolCalls = computed<SmsToolCall[]>(() => {
    for (let i = messages.value.length - 1; i >= 0; i--) {
      const calls = messages.value[i]?.toolCalls
      if (calls?.length) return calls
    }
    return []
  })

  function restorePending(): void {
    pendingForm.value = null
    pendingApproval.value = null
    for (let i = messages.value.length - 1; i >= 0; i--) {
      const ui = messages.value[i]?.ui
      if (!ui) continue
      if (ui.kind === 'form') pendingForm.value = ui
      else if (ui.kind === 'approval') pendingApproval.value = ui
      return
    }
  }

  function applyResponse(response: SmsChatResponse): void {
    if (response.conversationId) currentId.value = response.conversationId
    messages.value.push({
      role: 'assistant',
      content: response.message?.content ?? '',
      toolCalls: response.toolCalls?.length ? response.toolCalls : undefined,
      ui: response.ui
    })

    if (response.status === 'pending_form' && response.ui?.kind === 'form') {
      pendingForm.value = response.ui
      pendingApproval.value = null
    } else if (response.status === 'pending_confirmation' && response.pendingApproval) {
      pendingApproval.value = {
        kind: 'approval',
        batchId: response.pendingApproval.batchId,
        calls: response.pendingApproval.calls
      }
      pendingForm.value = null
    } else {
      pendingForm.value = null
      pendingApproval.value = null
    }

    if (response.status === 'failed') error.value = response.error ?? ''
  }

  async function init(): Promise<void> {
    await ready
  }

  async function load(id: number): Promise<void> {
    error.value = ''
    requestedId.value = id
    await history.refresh({ dedupe: 'defer' })
  }

  async function send(text: string, awardCertificate?: string): Promise<void> {
    const content = text.trim()
    if (import.meta.server || !user.value || !content || loading.value) return
    const actionRevision = revision
    error.value = ''
    sending.value = true
    messages.value.push({ role: 'user', content })
    if (title.value === '新对话') title.value = content.slice(0, 30)
    try {
      const response = await requestFetch<SmsChatResponse>('/api/agent/chat', {
        method: 'POST',
        body: { conversationId: currentId.value ?? undefined, message: content, awardCertificate }
      })
      if (actionRevision === revision) applyResponse(response)
    } catch (e) {
      if (actionRevision === revision) error.value = errorMessage(e)
    } finally {
      if (actionRevision === revision) sending.value = false
    }
  }

  async function decide(batchId: string, decision: 'approve' | 'reject'): Promise<void> {
    if (import.meta.server || !user.value || submitting.value) return
    const actionRevision = revision
    submitting.value = true
    error.value = ''
    try {
      const response = await requestFetch<SmsChatResponse>(`/api/agent/approvals/${batchId}`, {
        method: 'POST',
        body: { decision }
      })
      if (actionRevision === revision) {
        pendingApproval.value = null
        applyResponse(response)
      }
    } catch (e) {
      if (actionRevision === revision) error.value = errorMessage(e)
    } finally {
      if (actionRevision === revision) submitting.value = false
    }
  }

  async function submitDraft(draftId: number, payload: Record<string, unknown>): Promise<void> {
    if (import.meta.server || !user.value || submitting.value) return
    const actionRevision = revision
    submitting.value = true
    error.value = ''
    try {
      const response = await requestFetch<SmsChatResponse>(`/api/agent/drafts/${draftId}/submit`, {
        method: 'POST',
        body: { payload }
      })
      if (actionRevision === revision) {
        pendingForm.value = null
        applyResponse(response)
      }
    } catch (e) {
      if (actionRevision === revision) error.value = errorMessage(e)
    } finally {
      if (actionRevision === revision) submitting.value = false
    }
  }

  async function cancelDraft(draftId: number): Promise<void> {
    if (import.meta.server || !user.value) return
    pendingForm.value = null
    try {
      await requestFetch(`/api/agent/drafts/${draftId}`, { method: 'DELETE' })
    } catch {
      // Cancelling is best-effort; the draft simply stays open server-side.
    }
  }

  function reset(): void {
    requestedId.value = null
    clearState()
  }

  return {
    messages,
    currentId,
    title,
    loading,
    submitting,
    error,
    pendingForm,
    pendingApproval,
    latestToolCalls,
    ready,
    init,
    load,
    send,
    decide,
    submitDraft,
    cancelDraft,
    reset
  }
}

export function useSmsConversations() {
  const requestFetch = useRequestFetch()
  const { user, actor } = useChatActor()
  const result = useAsyncData(
    () => `sms:conversations:${actor.value}`,
    async (_nuxtApp, { signal }) => {
      const scope = actor.value
      const response = user.value
        ? await requestFetch<{ items: SmsConversationSummary[] }>('/api/agent/conversations', { signal })
        : { items: [] }
      return { actor: scope, items: response.items ?? [] }
    }
  )
  const items = computed(() => result.data.value?.actor === actor.value ? result.data.value.items : [])
  const ready = result.then(() => undefined)

  async function refresh(): Promise<void> {
    await result.refresh()
  }

  async function remove(id: number): Promise<void> {
    if (import.meta.server || !user.value) return
    const scope = actor.value
    await requestFetch(`/api/agent/conversations/${id}`, { method: 'DELETE' })
    if (scope === actor.value) {
      result.data.value = { actor: scope, items: items.value.filter(item => item.id !== id) }
    }
  }

  async function rename(id: number, title: string): Promise<void> {
    if (import.meta.server || !user.value) return
    const scope = actor.value
    const row = await requestFetch<SmsConversationSummary>(`/api/agent/conversations/${id}`, {
      method: 'PUT',
      body: { title }
    })
    if (scope === actor.value) {
      result.data.value = { actor: scope, items: items.value.map(item => item.id === id ? row : item) }
    }
  }

  return { items, loading: result.pending, error: result.error, ready, refresh, remove, rename }
}
