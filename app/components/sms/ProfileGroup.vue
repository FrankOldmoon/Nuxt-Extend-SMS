<script setup lang="ts">
import type { SmsProfileKind } from '../../composables/useSmsProfile'

const props = defineProps<{ kind: SmsProfileKind, id: number, target: SmsProfileKind }>()
const { s } = useSmsLocale()
const profile = useSmsProfile()
const route = useRoute()
const router = useRouter()
const pageKey = { classes: 'classPage', teachers: 'teacherPage', students: 'studentPage', studentAwards: 'awardPage' }[props.target]
const page = computed(() => {
  const value = Number(route.query[pageKey])
  return Number.isSafeInteger(value) && value > 0 && value <= 10000 ? value : 1
})
function changePage(n: number) {
  void router.replace({ path: route.path, query: { ...route.query, [pageKey]: n === 1 ? undefined : String(n) }, hash: route.hash })
}
type Row = { id: number, label: string, role?: string, subject?: string, year?: string }
const request = useRequestFetch()
const { data, status, error, refresh } = await useAsyncData(
  () => ['sms-links', props.kind, props.id, props.target, page.value].join(':'),
  () => request<{ rows: Row[], more: boolean }>('/api/sms/profiles/' + props.kind + '/' + props.id, { query: { target: props.target, page: page.value } }),
  { getCachedData: () => undefined })
</script>

<template>
  <section class="space-y-2 rounded-lg border border-default p-3">
    <h3 class="font-semibold">
      {{ s(profileTitles[target]) }}
    </h3>
    <UButton v-if="error" size="xs" variant="soft" @click="refresh()">
      {{ s('重试') }}
    </UButton>
    <p v-else-if="status === 'pending'" class="text-sm text-muted">
      {{ s('正在加载…') }}
    </p>
    <div v-else-if="data?.rows.length" class="flex flex-wrap gap-2">
      <button v-for="r in data.rows" :key="[r.id, r.role, r.subject, r.year].join(':')" type="button"
              class="rounded-md border border-default px-2.5 py-1.5 text-left text-sm hover:bg-elevated" @click="profile.open(target, r.id)">
        <span class="font-medium text-primary">{{ r.label }}</span>
        <span v-if="r.role || r.subject || r.year" class="block text-xs text-muted">
          {{ [r.role && s(r.role === 'homeroom' ? '班主任' : '任课教师'), r.subject, r.year].filter(Boolean).join(' · ') }}
        </span>
      </button>
    </div>
    <p v-else class="text-sm text-muted">
      {{ s('暂无可查看的关联记录') }}
    </p>
    <div v-if="page > 1 || data?.more" class="flex gap-2">
      <UButton v-if="page > 1" size="xs" variant="ghost" @click="changePage(page - 1)">
        {{ s('上一页') }}
      </UButton>
      <UButton v-if="data?.more" size="xs" variant="ghost" @click="changePage(page + 1)">
        {{ s('下一页') }}
      </UButton>
    </div>
  </section>
</template>
