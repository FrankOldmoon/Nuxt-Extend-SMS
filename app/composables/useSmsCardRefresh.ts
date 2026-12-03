/** Refresh an interactive card without removing its last successful result. */
export function useSmsCardRefresh<T, Scope extends Record<string, unknown>>(
  scope: () => Scope,
  options: {
    request: (query: Scope, signal?: AbortSignal) => Promise<T>
    apply: (data: T) => void
    errorMessage: (cause: unknown) => string
    initialData: boolean
    initialError?: string
  }
) {
  const key = computed(() => JSON.stringify(scope()))
  const dataKey = ref(options.initialData ? key.value : '')
  const hasData = ref(options.initialData)
  const loading = ref(false)
  const error = ref(options.initialError ?? '')
  const scopeMatches = computed(() => hasData.value && dataKey.value === key.value)
  const canAct = computed(() => scopeMatches.value && !loading.value && !error.value)
  let revision = 0
  let controller: AbortController | undefined

  function invalidate(): void {
    revision += 1
    controller?.abort()
    controller = undefined
    loading.value = false
  }

  async function refresh(): Promise<T | undefined> {
    invalidate()
    const requestRevision = revision
    const requestKey = key.value
    const query = { ...scope() }
    controller = new AbortController()
    loading.value = true
    error.value = ''
    try {
      const data = await options.request(query, controller.signal)
      if (requestRevision !== revision || requestKey !== key.value) return
      options.apply(data)
      dataKey.value = requestKey
      hasData.value = true
      return data
    } catch (cause) {
      if (requestRevision === revision && requestKey === key.value) error.value = options.errorMessage(cause)
    } finally {
      if (requestRevision === revision) loading.value = false
    }
  }

  // Prevent writes immediately on scope changes, then batch changes into one request.
  watch(key, invalidate, { flush: 'sync' })
  watch(key, () => void refresh())
  onBeforeUnmount(invalidate)

  return { loading, error, hasData, scopeMatches, canAct, refresh }
}
