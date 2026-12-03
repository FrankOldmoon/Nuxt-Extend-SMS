<script setup lang="ts">
import { weeklySlots, lessonParts, lessonTone, type ScheduleWeek, type ScheduleSheet, type ScheduleRow } from '../../utils/scheduleWeek'

const props = defineProps<{ kind: string, month?: string, date?: string, query?: string, weekday?: string | number, initialSheet?: string, comparison?: boolean }>()
const emit = defineEmits<{ teacherSelected: [name: string] }>()
function selectSheet(value: string) {
  sheet.value = value
  const choice = data.value?.sheets.find(item => sheetKey(item) === value)
  if (choice && props.kind === 'teacher') emit('teacherSelected', choice.owner.replace(/^Teacher\s*/i, '').replace(/^(?:Mrs|Miss|Ms|Mr|Dr)\.?\s*/i, '').replace(/([a-z])([A-Z])/g, '$1 $2'))
}
const { s } = useSmsLocale()
const { user } = useAuth()
const request = useRequestFetch()
const sheet = ref(props.initialSheet || '')
watch(() => [props.kind, props.query, props.date, props.month, props.weekday], () => {
  sheet.value = props.initialSheet || ''
}, { flush: 'sync' })
const focus = ref<ScheduleRow | null>(null)
const open = computed({
  get: () => !!focus.value,
  set: (v) => {
    if (!v) focus.value = null
  }
})
const filters = computed(() => ({ kind: props.kind, month: props.month, date: props.date, query: props.query || '', weekday: props.weekday || '', sheet: sheet.value, comparison: props.comparison ? '1' : undefined }))
const { data, status, error, refresh } = await useAsyncData(
  () => 'sms:week:' + JSON.stringify([user.value?.id, user.value?.role?.id, user.value?.role?.permissions, filters.value]),
  (_app, { signal }) => request<ScheduleWeek>('/api/modules/sms/schedules/week', { query: filters.value, signal })
)
const week = computed(() => weeklySlots(data.value?.rows ?? []))
const sheetKey = (item: ScheduleSheet) => JSON.stringify([item.file, item.page])
const dayNames = ['星期一', '星期二', '星期三', '星期四', '星期五']
const days = computed(() => props.weekday ? [Number(props.weekday)] : [1, 2, 3, 4, 5])
const mobileDay = ref(1)
const activeDay = computed(() => Number(props.weekday) || mobileDay.value)
const periodName = (period: string) => /^\d+$/.test(period) ? s('第{period}节', { period }) : period
</script>

<template>
  <section class="week-board min-w-0 rounded-xl border border-default bg-default" :aria-busy="status === 'pending'">
    <div v-if="error" class="p-4 text-sm" role="alert">
      {{ s('查询失败，请重试') }} <UButton size="xs" @click="refresh()">
        {{ s('重试') }}
      </UButton>
    </div>
    <template v-else-if="data?.selected">
      <header class="flex flex-wrap items-center justify-between gap-3 border-b border-default px-4 py-3">
        <div class="flex min-w-0 items-center gap-3">
          <UIcon name="i-lucide-calendar-range" class="size-5 shrink-0 text-primary" />
          <div>
            <h2 class="text-base font-semibold text-highlighted">
              {{ data.selected.owner }}
            </h2>
            <p class="text-xs text-muted">
              {{ data.selected.division }} · {{ s('周课表') }} <span v-if="data.selected.editionDate">· {{ s('原表日期') }} {{ data.selected.editionDate }}</span>
            </p>
          </div>
        </div>
        <select v-if="data.sheets.length > 1" class="max-w-full rounded-md border border-default bg-default p-2 text-sm"
                :aria-label="s('选择课表')" :value="sheetKey(data.selected)" @change="selectSheet(($event.target as HTMLSelectElement).value)">
          <option v-for="item in data.sheets" :key="sheetKey(item)" :value="sheetKey(item)">
            {{ item.division }} · {{ item.owner }} · {{ item.page }}
          </option>
        </select>
      </header>
      <div v-if="days.length > 1" class="day-picker gap-1 px-2 py-2" :aria-label="s('选择星期')">
        <button v-for="day in days" :key="day" type="button" :aria-pressed="activeDay === day" class="flex-1 rounded-md px-1 py-2 text-xs"
                :class="activeDay === day ? 'bg-primary/15 text-primary font-semibold' : 'text-muted'" @click="mobileDay = day">
          {{ s(dayNames[day-1]!) }}
        </button>
      </div>
      <div v-if="week.slots.length" class="overflow-x-auto">
        <table class="week-table w-full table-fixed text-left text-sm">
          <caption class="sr-only">
            {{ data.selected.owner }} · {{ s('周课表') }}
          </caption>
          <thead>
            <tr>
              <th scope="col" class="time-col">
                {{ s('节次') }}
              </th>
              <th v-for="day in days" :key="day" scope="col" :class="{ 'other-day': activeDay !== day }">
                {{ s(dayNames[day-1]!) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="slot in week.slots" :key="slot.period + slot.time">
              <th scope="row" class="time-col">
                <span>{{ periodName(slot.period) }}</span><small>{{ slot.time }}</small>
              </th>
              <td v-for="day in days" :key="day" :class="{ 'other-day': activeDay !== day }">
                <button v-for="lesson in slot.days.get(day)" :key="lesson.id" type="button" class="lesson"
                        :data-tone="lessonTone(lessonParts(lesson.detail).title)" :aria-label="lesson.detail" @click="focus = lesson">
                  <strong>{{ lessonParts(lesson.detail).title }}</strong>
                  <small v-if="lessonParts(lesson.detail).meta">{{ lessonParts(lesson.detail).meta }}</small>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-for="entry in week.unscheduled" :key="entry.id" class="p-3 text-sm">
        {{ entry.detail }}
      </p>
      <footer class="border-t border-default px-4 py-2 text-xs text-muted">
        {{ data.selected.file }} · {{ s(data.selected.file.endsWith('.docx') ? '文档表格' : '页') }} {{ data.selected.page }}
      </footer>
    </template>
    <p v-else class="p-4 text-sm text-muted" role="status">
      {{ s(status === 'pending' ? '正在加载课表' : date && kind === 'teacher' ? '未找到该日期的教师课表' : kind === 'student' && !query ? '请输入学号或完整姓名后查询' : '没有匹配的安排') }}
    </p>
    <UModal v-model:open="open" :title="focus?.owner || s('安排详情')">
      <template #body>
        <div v-if="focus" class="space-y-3">
          <p class="text-sm text-muted">
            {{ s(dayNames[(focus.weekday || 1)-1]!) }} · {{ periodName(focus.period || '') }} {{ focus.time }}
          </p>
          <p class="whitespace-pre-wrap break-words text-highlighted">
            {{ focus.detail }}
          </p>
          <p class="text-xs text-muted">
            {{ focus.file }} · {{ s(focus.file.endsWith('.docx') ? '文档表格' : '页') }} {{ focus.page }}
          </p>
        </div>
      </template>
    </UModal>
  </section>
</template>

<style scoped>
.week-board {container-type:inline-size}
.day-picker {display:none}
.week-table {border-collapse:separate;border-spacing:0}
.week-table th,.week-table td {border-inline-end:1px solid var(--ui-border);border-bottom:1px solid var(--ui-border);padding:.35rem;vertical-align:top}
.week-table tr>:last-child {border-inline-end:0}
.week-table tbody tr:last-child>* {border-bottom:0}
.week-table thead th {background:var(--ui-bg-elevated);padding:.65rem .5rem;font-size:.75rem}
.week-table .time-col {width:5.8rem;background:var(--ui-bg-muted);padding:.65rem .5rem;font-size:.78rem}
.time-col small,.lesson small {display:block;font-size:.68rem;font-weight:400;line-height:1.3;margin-top:.22rem}
.time-col small {color:var(--ui-text-muted);font-variant-numeric:tabular-nums}
.lesson {--tone:#467ba5;display:block;width:100%;text-align:start;padding:.5rem .55rem;border-inline-start:3px solid var(--tone);border-radius:.35rem;background:color-mix(in srgb,var(--tone) 12%,var(--ui-bg));color:var(--ui-text-highlighted);cursor:pointer}
.lesson+.lesson {margin-top:.2rem}
.lesson:hover,.lesson:focus-visible {outline:1px solid var(--tone)}
.lesson strong,.lesson small {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
.lesson strong {font-size:.81rem;line-height:1.25}
.lesson small {color:var(--ui-text-toned)}
.lesson[data-tone="1"] {--tone:#419689}.lesson[data-tone="2"] {--tone:#9f74ba}.lesson[data-tone="3"] {--tone:#c88846}.lesson[data-tone="4"] {--tone:#a9677a}.lesson[data-tone="5"] {--tone:#7a995b}
@container (max-width: 620px) {.other-day {display:none}.day-picker {display:flex}.week-table .time-col {width:5.5rem}}
</style>
