<script setup lang="ts">
import { weeklyKinds, type ScheduleRow } from '../../utils/scheduleWeek'

const props = defineProps<{ kind?: string, month?: string, query?: string, weekday?: number, date?: string, offset?: number }>()
const { s } = useSmsLocale()
const request = useRequestFetch()
const weekly = weeklyKinds.includes(props.kind || 'calendar')
// Offset refers to rows in the original Chat query. Open the corresponding source sheet.
const data = await useSmsCardData('schedule-result', () =>
  weekly && !props.offset ? Promise.resolve([] as ScheduleRow[]) : request<ScheduleRow[]>('/api/modules/sms/schedules', { query: { ...props } }), { ...props })
const first = computed(() => data.data.value?.[0])
</script>

<template>
  <div class="min-w-0">
    <p v-if="data.error.value" role="alert">
      {{ s('查询失败，请重试') }}
    </p>
    <SmsWeeklySchedule v-else-if="weekly && (!offset || first)" :kind="kind!" :month="month" :date="kind === 'teacher' ? date : undefined" :query="query" :weekday="weekday" :initial-sheet="first ? JSON.stringify([first.file, first.page]) : undefined" />
    <SmsTeachingDuty v-else-if="kind === 'duty' && data.data.value?.[0]?.dutyFields" :rows="data.data.value" />
    <ul v-else-if="data.data.value?.length" class="divide-y divide-default rounded-lg border border-default">
      <li v-for="row in data.data.value" :key="row.id" class="p-3 text-sm">
        <p class="font-medium">
          {{ row.start || row.owner }}<template v-if="row.end && row.end !== row.start">
            – {{ row.end }}
          </template>
        </p>
        <p class="whitespace-pre-wrap">
          {{ row.detail }}
        </p>
        <small class="text-muted">{{ row.file }} · {{ row.page }}</small>
      </li>
    </ul>
    <p v-else>
      {{ s('没有匹配的安排') }}
    </p>
  </div>
</template>
