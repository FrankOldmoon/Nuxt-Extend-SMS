import { hash } from 'ohash'

/** Cache initial card data by its request, independent of async component mount order. */
export function useSmsCardData<T>(name: string, load: () => Promise<T>, scope: Record<string, unknown>) {
  const { user } = useAuth()
  const route = useRoute()
  const actor = {
    id: user.value?.id ?? 'anonymous',
    role: user.value?.role?.id,
    permissions: [...(user.value?.role?.permissions ?? [])].sort()
  }
  return useAsyncData(`sms:card:${hash(actor)}:${name}:${hash({ path: route.path, scope })}`, () => load(), { deep: true })
}
