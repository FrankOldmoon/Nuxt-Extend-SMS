export type SmsProfileKind = 'classes' | 'teachers' | 'students' | 'studentAwards'
export const profileTitles = { classes: '班级', teachers: '教师', students: '学生', studentAwards: '学生获奖记录' }
const chatEdit = shallowRef<{ location: string, edit: () => void } | null>(null)

export function useSmsProfile() {
  const route = useRoute()
  const router = useRouter()
  const current = computed(() => {
    const match = /^(classes|teachers|students|studentAwards)\.(\d+)$/.exec(String(route.query.profile ?? ''))
    return match && Number.isSafeInteger(Number(match[2])) && Number(match[2]) > 0
      ? { kind: match[1] as SmsProfileKind, id: Number(match[2]) }
      : null
  })
  async function open(kind: SmsProfileKind, id: number, edit?: () => void) {
    const profile = kind + '.' + id
    const { studentPage, teacherPage, classPage, awardPage, ...origin } = route.query
    const location = { path: route.path, query: { ...origin, profile }, hash: route.hash }
    if (!current.value) chatEdit.value = edit ? { location: router.resolve(location).fullPath, edit } : null
    if (route.query.profile !== profile) await router.push({ ...location, state: { smsProfileParent: route.fullPath } })
  }
  function back() {
    if (window.history.state?.smsProfileParent && window.history.state.back === window.history.state.smsProfileParent) router.back()
    else {
      const { profile, studentPage, teacherPage, classPage, awardPage, ...query } = route.query
      void router.replace({ path: route.path, query, hash: route.hash })
    }
  }
  const editAction = computed(() => chatEdit.value?.location === route.fullPath ? chatEdit.value.edit : null)
  return { current, open, back, editAction }
}
