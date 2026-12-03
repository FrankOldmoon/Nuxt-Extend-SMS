<script setup lang="ts">
import type { ScheduleRow } from '../../utils/scheduleWeek'

const props = defineProps<{ rows: ScheduleRow[], initialDate: string, keyword: string, pending: boolean }>()
const emit = defineEmits<{ search: [value: string], teachingDays: [] }>()
const { s, dateLocale } = useSmsLocale()
const today = useState('sms:calendar:today', () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date()))
const dateOf = (iso: string) => new Date(iso + 'T00:00:00Z')
const isoOf = (value: Date) => value.toISOString().slice(0, 10)
const initial = dateOf(props.initialDate)
const selected = ref(Number.isFinite(initial.getTime()) && isoOf(initial) === props.initialDate ? props.initialDate : today.value)
const month = computed(() => selected.value.slice(0, 7))
const input = ref(props.keyword)
const searchOpen = ref(!!props.keyword)
const monthLabel = computed(() => new Intl.DateTimeFormat(dateLocale.value, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(dateOf(selected.value)))
const weekdayLabels = computed(() => {
  const format = new Intl.DateTimeFormat(dateLocale.value, { weekday: 'short', timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, i) => format.format(Date.UTC(2024, 0, 1 + i)))
})
const onDay = (day: string) => props.rows.filter(row => row.start && row.start <= day && (row.end || row.start) >= day)
const agenda = computed(() => onDay(selected.value))
const undated = computed(() => props.rows.filter(row => !row.start))
const cells = computed(() => {
  const first = dateOf(month.value + '-01')
  const y = first.getUTCFullYear()
  const m = first.getUTCMonth()
  const offset = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
    const date = new Date(Date.UTC(y, m, i + 1 - offset))
    const iso = isoOf(date)
    return { iso, number: date.getUTCDate(), events: onDay(iso), adjacent: date.getUTCMonth() !== m }
  })
})
function stepMonth(delta: number) {
  const day = dateOf(month.value + '-01')
  day.setUTCMonth(day.getUTCMonth() + delta)
  selected.value = isoOf(day)
}
function toggleSearch() {
  searchOpen.value = !searchOpen.value
  if (!searchOpen.value) {
    input.value = ''
    emit('search', '')
  }
}
</script>

<template>
  <section class="space-y-3" :aria-busy="pending">
    <div class="overflow-hidden rounded-xl border border-default bg-default">
      <header class="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5">
        <h2 class="text-lg font-semibold tabular-nums">
          {{ monthLabel }}
        </h2>
        <div class="flex items-center gap-1">
          <label class="relative flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-elevated focus-within:ring-2">
            <UIcon name="i-lucide-calendar-days" />
            <input type="date" :aria-label="s('筛选日期')" :value="selected"
                   class="absolute inset-0 w-full cursor-pointer opacity-0" @click="($event.target as HTMLInputElement).showPicker?.()"
                   @change="selected = ($event.target as HTMLInputElement).value || today">
          </label>
          <UButton icon="i-lucide-search" size="sm" variant="ghost" color="neutral" :aria-label="s('搜索校历')" :aria-expanded="searchOpen" @click="toggleSearch" />
          <UButton icon="i-lucide-chevron-left" size="sm" variant="ghost" color="neutral" :aria-label="s('上个月')" @click="stepMonth(-1)" />
          <UButton size="sm" variant="outline" color="neutral" @click="selected = today">
            {{ s('今天') }}
          </UButton>
          <UButton icon="i-lucide-chevron-right" size="sm" variant="ghost" color="neutral" :aria-label="s('下个月')" @click="stepMonth(1)" />
        </div>
      </header>
      <form v-if="searchOpen" class="flex gap-2 px-3 pb-3" @submit.prevent="emit('search', input.trim())">
        <input v-model="input" type="search" :aria-label="s('关键词')" :placeholder="s('关键词')" class="min-w-0 flex-1 rounded border border-default bg-default px-3 py-1.5 text-sm">
        <UButton type="submit" size="sm">
          {{ s('搜索') }}
        </UButton>
      </form>
      <div v-if="keyword && !pending" class="max-h-36 overflow-auto border-t border-default px-3 py-2 text-sm">
        <span v-if="!rows.length">{{ s('没有匹配的安排') }}</span>
        <button v-for="row in rows.filter(r => r.start)" :key="row.id" type="button" class="block text-left text-primary hover:underline" @click="selected = row.start!">
          {{ row.start }} · {{ row.detail }}
        </button>
      </div>
      <div class="grid grid-cols-7 border-y border-default bg-elevated/50">
        <span v-for="label in weekdayLabels" :key="label" class="p-2 text-center text-xs font-medium text-muted">{{ label }}</span>
      </div>
      <div class="month-grid grid grid-cols-7">
        <button v-for="day in cells" :key="day.iso" type="button" :data-date="day.iso" :aria-pressed="day.iso === selected"
                :aria-current="day.iso === today ? 'date' : undefined" :aria-label="[day.iso, ...day.events.map(e => e.detail)].join(' · ')"
                class="day flex min-w-0 flex-col items-start gap-1 p-1 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary sm:p-2"
                :class="[day.iso === selected ? 'bg-primary/10 ring-1 ring-inset ring-primary' : 'hover:bg-elevated', day.adjacent ? 'text-muted bg-elevated/30' : 'text-highlighted']"
                @click="selected = day.iso">
          <span class="inline-flex size-6 items-center justify-center rounded-full text-sm tabular-nums" :class="day.iso === today ? 'bg-primary font-semibold text-inverted' : ''">{{ day.number }}</span>
          <span v-for="event in day.events.slice(0, 2)" :key="event.id" class="hidden w-full truncate rounded border-s-2 border-primary bg-primary/10 px-1 text-xs sm:block" :title="event.detail">{{ event.detail }}</span>
          <span v-if="day.events.length > 2" class="hidden text-xs text-muted sm:block">+{{ day.events.length - 2 }}</span>
          <span v-if="day.events.length" class="ml-2 size-1.5 rounded-full bg-primary sm:hidden" />
        </button>
      </div>
    </div>
    <section class="rounded-lg border border-default bg-default px-4 py-3" aria-live="polite">
      <h3 class="font-semibold">
        {{ selected }}
      </h3>
      <p v-if="pending" class="mt-2 text-sm text-muted">
        {{ s('正在加载…') }}
      </p>
      <p v-else-if="!agenda.length" class="mt-2 text-sm text-muted">
        {{ s(keyword ? '没有匹配的安排' : '当天没有日程') }}
      </p>
      <div v-for="event in agenda" :key="event.id" class="mt-3 border-s-2 border-primary ps-3">
        <p class="text-sm font-medium">
          {{ event.detail }}
        </p>
        <p class="mt-1 text-xs text-muted">
          {{ event.start }}<template v-if="event.end && event.end !== event.start">
            – {{ event.end }}
          </template> · {{ event.file }} · {{ s('页') }} {{ event.page }}
        </p>
      </div>
    </section>
    <div class="flex flex-wrap items-start justify-between gap-2 text-sm">
      <details v-if="undated.length" class="min-w-0">
        <summary class="cursor-pointer text-muted">
          {{ s('原表未列日期') }} ({{ undated.length }})
        </summary>
        <p v-for="event in undated" :key="event.id" class="mt-2">
          {{ event.detail }} · {{ event.file }} · {{ s('页') }} {{ event.page }}
        </p>
      </details>
      <button type="button" class="text-primary hover:underline" @click="emit('teachingDays')">
        {{ s('每月教学日数') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.day { min-height: 3.4rem; border-bottom: 1px solid var(--ui-border); }
.day:not(:nth-child(7n)) { border-inline-end: 1px solid var(--ui-border); }
.day:nth-last-child(-n+7) { border-bottom: 0; }
@media (min-width: 640px) { .day { min-height: clamp(5rem, 9vh, 7rem); } }
</style>
