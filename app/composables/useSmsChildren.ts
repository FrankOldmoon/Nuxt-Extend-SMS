import { hasSmsRole } from '../../shared/role'

export interface SmsGuardianChild {
  id: number
  name: string
  studentNo: string
  classId: number | null
  className: string | null
  status: string
}

/** Shared by pages and the selector so their first server render uses the same child. */
export function useSmsChildren() {
  const { user } = useAuth()
  const requestFetch = useRequestFetch()
  const actorId = user.value?.id ?? 'anonymous'
  const preference = useCookie<number | null>(`sms-child-${actorId}`, {
    default: () => null,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365
  })
  const preferredId = useState<number | null>(`sms:child-selection:${actorId}`, () => preference.value)
  const ready = useAsyncData(
    `sms:children:${actorId}`,
    () => hasSmsRole(user.value?.role?.name, 'guardian')
      ? requestFetch<SmsGuardianChild[]>('/api/modules/sms/guardian/children')
      : Promise.resolve([] as SmsGuardianChild[]),
    {
      default: () => [],
      getCachedData: (key, nuxtApp) => nuxtApp.payload.data[key]
    }
  )
  const children = computed(() => ready.data.value ?? [])
  const selectedChild = computed(() => children.value.find(child => child.id === Number(preferredId.value)) ?? children.value[0] ?? null)
  const selectedId = computed<number | null>({
    get: () => selectedChild.value?.id ?? null,
    set: (id) => {
      // A preference never grants access to a student outside this guardian's list.
      const child = children.value.find(item => item.id === id)
      preferredId.value = child?.id ?? null
      preference.value = child?.id ?? null
    }
  })
  return { children, selectedId, selectedChild, ready, pending: ready.pending, error: ready.error }
}
