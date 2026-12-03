<script setup lang="ts">
const props = defineProps<{ studentId: number }>()
const { s } = useSmsLocale()
const localePath = useLocalePath()
const offset = ref(0)
const request = useRequestFetch()
const { data, status, error, refresh } = await useAsyncData(
  () => `sms-student-awards-${props.studentId}-${offset.value}`,
  () => request<{ rows: { id: number, competition: string, award: string, resultDate: string | null }[], more: boolean }>(
    '/api/sms/students/' + props.studentId + '/awards', { query: { offset: offset.value } }),
  { getCachedData: () => undefined })
</script>

<template>
  <section class="mt-4 rounded-lg border border-default p-3">
    <h3 class="mb-2 flex items-center gap-2 text-sm font-semibold">
      <UIcon name="i-lucide-trophy" />{{ s('学生获奖记录') }}
    </h3>
    <p v-if="error" class="text-sm text-error">
      {{ s('加载获奖记录失败') }} <button type="button" class="underline" @click="refresh()">
        {{ s('重试') }}
      </button>
    </p>
    <p v-else-if="status === 'pending'" class="text-sm text-muted">
      {{ s('正在加载…') }}
    </p>
    <ul v-else-if="data?.rows.length" class="divide-y divide-default">
      <li v-for="row in data.rows" :key="row.id" class="py-2 text-sm">
        <NuxtLink class="font-semibold text-primary hover:underline" :to="{ path: localePath('/sms/awards'), query: { table: 'studentAwards', record: row.id } }">{{ row.competition }}</NuxtLink>
        <div>{{ row.award }} <span class="ml-2 text-muted">{{ row.resultDate }}</span></div>
      </li>
    </ul>
    <p v-else class="text-sm text-muted">
      {{ s('暂无获奖记录') }}
    </p>
    <div v-if="offset || data?.more" class="mt-2 flex gap-2">
      <UButton v-if="offset" type="button" variant="ghost" @click="offset -= 10">
        {{ s('上一页') }}
      </UButton>
      <UButton v-if="data?.more" type="button" variant="ghost" @click="offset += 10">
        {{ s('下一页') }}
      </UButton>
    </div>
  </section>
</template>
