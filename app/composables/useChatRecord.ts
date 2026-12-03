import { createCrudMutation, isCrudOutcomeUnknown } from '~/utils/crudMutation'

/**
 * Shared detail/edit lifecycle for chat table components.
 *
 * Detail and update always go through the permission-checked generic CRUD API
 * (`/api/dashboard/data/<table>/<id>`). The server checks the edit version
 * and records the write receipt in the same transaction as the update.
 */
export interface UseChatRecordOptions {
  table: string
  fallbackError: string
  onSaved?: (item: Record<string, unknown> | null, id: number) => void
}

function errorMessage(value: unknown, fallback: string): string {
  if (value && typeof value === 'object') {
    const data = (value as { data?: { message?: unknown, statusMessage?: unknown } }).data
    if (data) {
      if (typeof data.message === 'string' && data.message) return data.message
      if (typeof data.statusMessage === 'string' && data.statusMessage) return data.statusMessage
      if (typeof (data as { statusCode?: unknown }).statusCode === 'number') {
        return (data as { statusCode: number }).statusCode === 403
          ? '没有权限执行此操作'
          : fallback
      }
    }
    const message = (value as { message?: unknown }).message
    if (typeof message === 'string' && message) return message
  }
  return fallback
}

function updateStamp(record: Record<string, unknown> | null | undefined): string {
  if (!record) return ''
  const value = record.updatedAt ?? record.updated_at
  return value === null || value === undefined ? '' : String(value)
}

export function useChatRecord(options: UseChatRecordOptions) {
  const requestFetch = useRequestFetch()
  const toast = useToast()
  const { s } = useSmsLocale()
  const dialogOpen = ref(false)
  const selected = ref<Record<string, unknown> | null>(null)
  const detailLoading = ref(false)
  const detailError = ref('')
  const saving = ref(false)
  const unconfirmed = ref(false)
  let submitted: Record<string, unknown> | undefined
  let mutation = createCrudMutation()
  let openedId: number | undefined
  let disposed = false
  let revision = 0
  onScopeDispose(() => {
    disposed = true
    revision++
  })

  watch(dialogOpen, (open) => {
    if (!open) {
      revision += 1
      detailLoading.value = false
      saving.value = false
    }
  }, { flush: 'sync' })

  async function open(id: number): Promise<void> {
    if (dialogOpen.value && openedId === id && (detailLoading.value || selected.value)) return
    const requestRevision = ++revision
    openedId = id
    mutation = createCrudMutation()
    submitted = undefined
    unconfirmed.value = false
    dialogOpen.value = true
    selected.value = null
    detailError.value = ''
    detailLoading.value = true
    saving.value = false
    try {
      const response = await requestFetch<{ item: Record<string, unknown> }>(
        `/api/dashboard/data/${options.table}/${id}`, { retry: 0, timeout: 15_000 }
      )
      if (requestRevision === revision) selected.value = response.item
    } catch (value) {
      if (requestRevision === revision) detailError.value = errorMessage(value, options.fallbackError)
    } finally {
      if (requestRevision === revision) detailLoading.value = false
    }
  }

  function retryDetail(): void {
    if (dialogOpen.value && openedId !== undefined) void open(openedId)
  }

  async function save(payload: Record<string, unknown>): Promise<void> {
    const id = openedId
    if (!dialogOpen.value || !selected.value || !id || saving.value) return
    const requestRevision = revision
    saving.value = true
    detailError.value = ''
    submitted ??= { ...payload }
    let result: { item: Record<string, unknown> | null }
    try {
      result = await mutation.run(requestFetch, `/api/dashboard/data/${options.table}/${id}`, {
        method: 'PUT', body: submitted, receipts: true, expectedUpdatedAt: updateStamp(selected.value) || undefined
      })
    } catch (value) {
      if (requestRevision !== revision) return
      unconfirmed.value = isCrudOutcomeUnknown(value)
      if (unconfirmed.value) {
        detailError.value = '尚未确认保存结果，请重新确认本次保存。'
      } else {
        submitted = undefined
        const code = (value as { data?: { data?: { code?: string } } } | null)?.data?.data?.code
        detailError.value = code === 'STALE_RECORD'
          ? '记录已被他人修改，请关闭弹窗后重新打开再试。'
          : errorMessage(value, '保存记录失败')
      }
      return
    } finally {
      if (requestRevision === revision) saving.value = false
    }
    if (disposed) return
    if (requestRevision === revision) {
      submitted = undefined
      unconfirmed.value = false
      selected.value = result.item
      if (!result.item) {
        dialogOpen.value = false
        toast.add({ title: s('已保存。此记录已不在当前可查看范围内。'), color: 'success' })
      }
    }
    options.onSaved?.(result.item, id)
  }

  return { dialogOpen, selected, detailLoading, detailError, saving, unconfirmed, open, retryDetail, save }
}
