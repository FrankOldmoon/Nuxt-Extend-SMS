<script setup lang="ts">
import { weeklyKinds, type ScheduleRow } from '../../utils/scheduleWeek'
import { calendarKinds, timetableKinds, timetableGroups, type ScheduleKind } from '../../utils/scheduleSections'

const props = defineProps<{ section: 'calendar' | 'timetables' }>()
const { s } = useSmsLocale()
const calendarPage = props.section === 'calendar'
const title = computed(() => s(calendarPage ? '校历' : '课程表'))
useHead(() => ({ title: title.value }))
const categories = calendarPage ? calendarKinds : timetableKinds
const days = ['全部工作日', '星期一', '星期二', '星期三', '星期四', '星期五']
const route = useRoute()
const requested = route.query.kind === 'previous' ? 'teacher' : route.query.kind
const initialKind = typeof requested === 'string' && Object.hasOwn(categories, requested)
  ? requested as ScheduleKind
  : calendarPage ? 'calendar' : 'class'
const kind = ref<ScheduleKind>(initialKind)
// Saved month links open the matching source edition in the calendar.
const legacyDate = route.query.kind === 'previous' || route.query.month === '2026-08' ? '2026-08-18' : route.query.month === '2026-09' ? '2026-09-11' : ''
const initialDate = typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : legacyDate
const otherDate = ref('')
const query = ref(typeof route.query.q === 'string' ? route.query.q.slice(0, 160) : '')
const dutyTeacher = ref(typeof route.query.teacher === 'string' ? route.query.teacher : '')
const dutyMode = ref<'class' | 'teacher'>(initialKind === 'duty' && dutyTeacher.value ? 'teacher' : 'class')
const view = ref<'week' | 'list'>('week')
const isWeekly = computed(() => weeklyKinds.includes(kind.value))
const showWeek = computed(() => isWeekly.value && view.value === 'week')
const compare = ref(false)
const calendarType = computed(() => kind.value === 'calendar' || kind.value === 'teaching-days')
const date = ref(initialDate)
const weekday = ref('')
const applied = ref({ kind: kind.value, query: dutyMode.value === 'teacher' ? '' : query.value, date: initialDate, weekday: '', offset: 0 })
function search() {
  applied.value = { kind: kind.value, query: query.value.trim(), date: calendarType.value || kind.value === 'teacher' ? date.value : '', weekday: isWeekly.value ? weekday.value : '', offset: 0 }
}
watch(kind, () => {
  query.value = ''
  date.value = ''
  otherDate.value = ''
  compare.value = false
  weekday.value = ''
  dutyMode.value = 'class'
  dutyTeacher.value = ''
  search()
})

function openDutyTeacher(name = '') {
  dutyTeacher.value = name
  dutyMode.value = 'teacher'
  if (applied.value.query || query.value) {
    query.value = ''
    search()
  }
}

const request = useRequestFetch()
const { user } = useAuth()
const { data: result, status, error, refresh } = await useAsyncData(
  () => 'sms:schedules:' + JSON.stringify([user.value?.id, user.value?.role, applied.value, showWeek.value]),
  async (_app, { signal }) => {
    const params = applied.value
    const grouped = params.kind === 'duty' || params.kind === 'allocation' || params.kind === 'calendar'
    async function loadRows(query: string) {
      const rows: ScheduleRow[] = []
      do {
        const page = await request<ScheduleRow[]>('/api/modules/sms/schedules', { query: { ...params, query, date: params.kind === 'calendar' ? '' : params.date, offset: params.offset + rows.length }, signal })
        rows.push(...page)
        if (page.length < 60) break
      } while (grouped)
      return rows
    }
    const rows = showWeek.value ? [] : await loadRows(params.query)
    const sheetRows = params.kind === 'allocation' && params.query && rows.length ? await loadRows('') : rows
    return { params, rows, sheetRows }
  }
)
const data = computed(() => {
  const response = result.value
  if (response?.params.kind !== applied.value.kind || response.params.query !== applied.value.query) return undefined
  return response?.rows
})
function paginate(delta: number) {
  applied.value = { ...applied.value, offset: Math.max(0, applied.value.offset + delta) }
}
</script>

<template>
  <main class="min-h-0 flex-1 overflow-auto p-4">
    <section class="mx-auto max-w-6xl space-y-4">
      <h1 class="text-xl font-semibold">
        {{ title }}
      </h1>
      <form v-if="kind !== 'calendar'" class="flex flex-wrap items-end gap-3" @submit.prevent="search">
        <label class="grid gap-1 text-sm">{{ s('查询类型') }}
          <select v-model="kind" class="rounded border border-default bg-default p-2">
            <template v-if="calendarPage">
              <option v-for="(label, key) in calendarKinds" :key="key" :value="key">{{ s(label) }}</option>
            </template>
            <template v-else>
              <optgroup v-for="(items, group) in timetableGroups" :key="group" :label="s(group)">
                <option v-for="(label, key) in items" :key="key" :value="key">{{ s(label) }}</option>
              </optgroup>
            </template>
          </select>
        </label>
        <label v-if="kind === 'teacher'" class="grid gap-1 text-sm">{{ s('原表日期') }}
          <input v-model="date" type="date" class="rounded border border-default bg-default p-2" @change="search()">
        </label>
        <label v-if="kind !== 'duty' || dutyMode === 'class'" class="grid gap-1 text-sm">{{ s(calendarPage ? '关键词' : kind === 'student' ? '学号或完整姓名' : '班号、姓名或关键词') }}
          <input v-model="query" type="search" class="rounded border border-default bg-default p-2">
        </label>
        <label v-if="calendarType" class="grid gap-1 text-sm">{{ s('筛选日期') }}
          <input v-model="date" type="date" class="rounded border border-default bg-default p-2">
        </label>
        <select v-else-if="isWeekly" v-model="weekday" @change="search()" :aria-label="s('全部工作日')" class="rounded border border-default bg-default p-2">
          <option v-for="(day, idx) in days" :key="day" :value="idx ? String(idx) : ''">
            {{ s(day) }}
          </option>
        </select>
        <UButton v-if="kind !== 'duty' || dutyMode === 'class'" type="submit" :loading="status === 'pending'">
          {{ s('搜索安排') }}
        </UButton>
      </form>
      <p v-if="kind === 'teacher' && date" class="text-sm text-muted">
        {{ s('选择原表标注的日期查看整周课表。清除日期可查看最新周课表。') }}
      </p>
      <p v-if="kind === 'student'" class="text-sm text-muted">
        {{ s('按学生所属班级展示，走班选项以个人选课确认为准。') }}
      </p>
      <div v-if="isWeekly" class="inline-flex gap-1 rounded-lg border border-default bg-elevated p-1">
        <UButton size="sm" icon="i-lucide-calendar-days" :variant="showWeek ? 'solid' : 'ghost'" :aria-pressed="showWeek" @click="view = 'week'">
          {{ s('周课表视图') }}
        </UButton>
        <UButton size="sm" icon="i-lucide-list" :variant="!showWeek ? 'solid' : 'ghost'" :aria-pressed="!showWeek" @click="view = 'list'">
          {{ s('明细列表') }}
        </UButton>
      </div>
      <label v-if="showWeek && kind === 'teacher'" class="flex items-center gap-2 text-sm">
        <input v-model="compare" type="checkbox">{{ s('对照另一份课表') }}
      </label>
      <label v-if="showWeek && compare && kind === 'teacher'" class="grid w-fit gap-1 text-sm">{{ s('对照日期') }}
        <input v-model="otherDate" type="date" class="rounded border border-default bg-default p-2">
      </label>
      <p v-if="showWeek && compare && kind === 'teacher' && !(applied.date && applied.query && otherDate)" class="text-sm text-muted">
        {{ s('输入教师姓名并选择两个日期') }}
      </p>
      <div v-else-if="showWeek && compare && kind === 'teacher'" class="grid min-w-0 gap-3 2xl:grid-cols-2">
        <section v-for="(day, index) in [applied.date, otherDate]" :key="index" class="min-w-0">
          <h2 class="mb-2 font-medium">
            {{ day }}
          </h2>
          <SmsWeeklySchedule kind="teacher" :date="day" :query="applied.query" :weekday="applied.weekday" />
        </section>
      </div>
      <div v-else-if="showWeek">
        <SmsWeeklySchedule :kind="applied.kind" :date="applied.kind === 'teacher' ? applied.date : undefined" @teacher-selected="query = $event" :query="applied.query" :weekday="applied.weekday" />
      </div>
      <UAlert v-else-if="error" color="error" :title="s('查询失败，请重试')" :description="error.data?.message" @click="refresh()" />
      <SmsMonthCalendar v-else-if="kind === 'calendar'" :rows="data ?? []" :initial-date="date" :keyword="applied.query" :pending="status === 'pending'" @search="query = $event; search()" @teaching-days="kind = 'teaching-days'" />
      <p v-else-if="applied.kind === 'duty' && !data" role="status" class="text-sm text-muted">
        {{ s('正在加载…') }}
      </p>
      <SmsTeachingDuty v-else-if="applied.kind === 'duty' && data && (!data.length || data[0]?.dutyFields)" :rows="data" :mode="dutyMode" :teacher="dutyTeacher" @class-view="dutyMode = 'class'" @teacher-view="openDutyTeacher" />
      <SmsAllocationSheet v-else-if="applied.kind === 'allocation' && data?.length" :rows="result?.sheetRows ?? data" :matches="data" :filtered="!!applied.query" />
      <div v-else-if="applied.kind === 'teaching-days' && data?.length" class="overflow-x-auto rounded-lg border border-default">
        <table class="w-full text-left text-sm">
          <caption class="sr-only">
            {{ s('每月教学日数') }}
          </caption>
          <thead class="bg-elevated">
            <tr>
              <th v-for="key in ['月份', '教学日数', '原表位置']" :key="key" scope="col" class="p-3">
                {{ s(key) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in data" :key="row.id" class="border-t border-default">
              <th scope="row" class="p-3">
                {{ row.owner }}
              </th>
              <td class="p-3 tabular-nums">
                {{ row.detail.replace(/^Teaching days:\s*(\d+)$/i, '$1') }}
              </td>
              <td class="p-3 text-xs text-muted">
                {{ row.file }} · {{ s('页') }} {{ row.page }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <section v-else-if="applied.kind === 'staff' && data?.length" class="divide-y divide-default rounded-lg border border-default">
        <details v-for="row in data" :key="row.id" :open="data.length === 1" class="p-3">
          <summary class="cursor-pointer font-medium">
            {{ row.owner }} · {{ s('页') }} {{ row.page }}
          </summary>
          <pre class="mt-3 overflow-auto rounded bg-elevated p-3 font-mono text-xs" tabindex="0">{{ row.detail }}</pre>
          <p class="mt-2 text-xs text-muted">
            {{ row.file }} · {{ s('页') }} {{ row.page }}
          </p>
        </details>
      </section>
      <div v-else-if="data?.length" class="overflow-x-auto rounded border border-default">
        <table class="w-full text-left text-sm">
          <thead class="bg-elevated">
            <tr>
              <th v-for="label in ['日程或时段', '学部及对象', '安排详情', '原表位置']" :key="label" class="p-3">
                {{ s(label) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in data" :key="row.id" class="border-t border-default align-top">
              <td class="p-3">
                <template v-if="row.start">
                  {{ row.start }}<template v-if="row.end !== row.start">
                    – {{ row.end }}
                  </template>
                </template>
                <template v-else>
                  {{ row.weekday ? s(days[row.weekday]!) : row.time ? s('未列星期') : '' }} {{ row.period }} {{ row.time }}
                </template>
              </td>
              <td class="p-3">
                {{ row.division }} {{ row.owner }} <span v-if="row.classCode" class="text-muted">({{ row.classCode }})</span>
              </td>
              <td class="whitespace-pre-wrap break-words p-3">
                <details v-if="kind === 'archive'">
                  <summary class="cursor-pointer text-primary">
                    {{ s('查看原表文字') }}
                  </summary>{{ row.detail }}
                </details>
                <template v-else>
                  {{ row.detail }}
                </template>
              </td>
              <td class="p-3 text-xs text-muted">
                {{ row.editionDate ? s('原表日期') + ' ' + row.editionDate + ' · ' : '' }}{{ row.file }} · {{ s(row.file.endsWith('.xlsx') ? (kind === 'archive' ? '工作表' : '工作表行') : row.file.endsWith('.docx') ? '文档表格' : '页') }} {{ row.page }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="status !== 'pending'" role="status">
        {{ s(kind === 'student' && !applied.query ? '请输入学号或完整姓名后查询' : '没有匹配的安排') }}
      </p>
      <div v-if="!showWeek && !['calendar', 'duty', 'allocation'].includes(applied.kind) && (applied.offset > 0 || data?.length === 60)" class="flex gap-2">
        <UButton :disabled="applied.offset === 0" variant="outline" @click="paginate(-60)">
          {{ s('上一页') }}
        </UButton>
        <UButton :disabled="data?.length !== 60" variant="outline" @click="paginate(60)">
          {{ s('下一页') }}
        </UButton>
      </div>
    </section>
  </main>
</template>
