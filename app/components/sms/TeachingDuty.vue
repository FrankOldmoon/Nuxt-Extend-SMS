<script setup lang="ts">
import type { ScheduleRow } from '../../utils/scheduleWeek'

const props = defineProps<{ rows: ScheduleRow[], mode: 'class' | 'teacher', teacher: string }>()
const { s } = useSmsLocale()
const labels: Record<string, string> = {
  'Class size': '班级人数',
  'Grade total': '年级人数',
  'Class Teachers': '班主任',
  'Grade Support': '年级支援',
  'English Language': '英语',
  'Reading': '阅读',
  'Literature': '文学',
  'Chinese Language': '中文',
  'Mathematics': '数学',
  'Science': '科学',
  'GS': '常识',
  'AI & STEAM': '人工智能与 STEAM',
  'Performing Arts': '表演艺术',
  'PE': '体育',
  'VA': '视觉艺术',
  'English Language / Reading / Literature': '英语、阅读及文学',
  'Table headings': '原表表头列名教师'
}
const emit = defineEmits<{ classView: [], teacherView: [name?: string] }>()
const label = (key: string) => s(labels[key] || key)
const summaryFields = ['Class Teachers', 'Grade Support', 'Class size', 'Grade total']
const counts = new Set(['Class size', 'Grade total'])
const groups = computed(() => props.rows.filter(row => row.owner !== 'Table headings' && row.dutyFields))
const headings = computed(() => props.rows.filter(row => row.owner === 'Table headings'))
const groupId = ref<number>()
const group = computed(() => groups.value.find(row => row.id === groupId.value) ?? groups.value[0])
const subjects = computed(() => Object.entries(group.value?.dutyFields ?? {}).filter(([field]) => !summaryFields.includes(field)))
const names = (value: string) => value.split(' / ')
const entries = computed(() => props.rows.flatMap(row =>
  Object.entries(row.dutyFields ?? {}).filter(([field]) => !counts.has(field)).map(([field, value]) => ({
    row, field, names: names(value)
  }))
))
const teacherNames = computed(() => [...new Set(entries.value.flatMap(entry => entry.names))].sort())
const teacher = computed(() => props.teacher || teacherNames.value[0] || '')
const assignments = computed(() => entries.value.filter(entry => entry.row.owner !== 'Table headings' && entry.names.includes(teacher.value)))
const sourceHeadings = computed(() => headings.value.flatMap(row =>
  Object.entries(row.dutyFields ?? {}).filter(([, value]) => props.mode === 'class' || names(value).includes(teacher.value))
    .map(([field, value]) => ({ row, field, value }))
))
const sources = computed(() => {
  const rows = props.mode === 'class' ? [group.value] : assignments.value.map(entry => entry.row)
  return [...new Set([...rows, ...sourceHeadings.value.map(entry => entry.row)]
    .filter((row): row is ScheduleRow => !!row).map(row => row.file + ' · ' + s('页') + ' ' + row.page))]
})
</script>

<template>
  <section class="min-w-0 space-y-4 rounded-lg border border-default bg-default p-4 sm:p-5">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="font-semibold">
        {{ s('小学教学分工') }}
      </h2>
      <div class="inline-flex gap-1 rounded-lg border border-default bg-elevated p-1">
        <UButton size="sm" :variant="mode === 'class' ? 'solid' : 'ghost'" :aria-pressed="mode === 'class'" @click="emit('classView')">
          {{ s('按班级查看') }}
        </UButton>
        <UButton size="sm" :variant="mode === 'teacher' ? 'solid' : 'ghost'" :aria-pressed="mode === 'teacher'" @click="mode !== 'teacher' && emit('teacherView')">
          {{ s('按教师查看') }}
        </UButton>
      </div>
    </header>
    <template v-if="mode === 'class' && group">
      <label class="flex flex-wrap items-center gap-2 text-sm">
        {{ s('班级或教学组') }}
        <select :value="group.id" class="rounded border border-default bg-default p-2" @change="groupId = Number(($event.target as HTMLSelectElement).value)">
          <option v-for="row in groups" :key="row.id" :value="row.id" :selected="group.id === row.id">{{ row.owner }}</option>
        </select>
      </label>
      <dl v-if="summaryFields.some(field => group?.dutyFields?.[field])" class="grid gap-4 rounded-md bg-elevated p-4 sm:grid-cols-2 lg:grid-cols-4">
        <template v-for="field in summaryFields" :key="field">
          <div v-if="group.dutyFields?.[field]">
            <dt class="text-xs text-muted">
              {{ label(field) }}
            </dt>
            <dd class="mt-1 text-sm font-medium">
              <template v-if="counts.has(field)">
                {{ group.dutyFields[field] }}
              </template>
              <template v-for="(name, index) in counts.has(field) ? [] : names(group.dutyFields[field]!)" :key="name">
                <span v-if="index" class="text-muted"> / </span>
                <button type="button" class="text-primary hover:underline" @click="emit('teacherView', name)">
                  {{ name }}
                </button>
              </template>
            </dd>
          </div>
        </template>
      </dl>
      <table class="w-full table-fixed text-left text-sm">
        <caption class="sr-only">
          {{ group.owner }} · {{ s('小学教学分工') }}
        </caption>
        <thead class="bg-elevated">
          <tr>
            <th scope="col" class="w-2/5 p-3">
              {{ s('科目') }}
            </th><th scope="col" class="p-3">
              {{ s('任课教师') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="[field, value] in subjects" :key="field" class="border-b border-default">
            <th scope="row" class="p-3 font-medium">
              {{ label(field) }}
            </th>
            <td class="break-words p-3">
              <template v-for="(name, index) in names(value)" :key="name">
                <span v-if="index" class="text-muted"> / </span>
                <button type="button" class="text-primary hover:underline" @click="emit('teacherView', name)">
                  {{ name }}
                </button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
    <template v-if="mode === 'teacher' && teacherNames.length">
      <label class="flex flex-wrap items-center gap-2 text-sm">
        {{ s('选择教师') }}
        <select :value="teacher" class="max-w-full rounded border border-default bg-default p-2" @change="emit('teacherView', ($event.target as HTMLSelectElement).value)">
          <option v-if="teacher && !teacherNames.includes(teacher)" :value="teacher" selected>{{ teacher }}</option>
          <option v-for="name in teacherNames" :key="name" :value="name" :selected="teacher === name">{{ name }}</option>
        </select>
      </label>
      <table v-if="assignments.length" class="w-full table-fixed text-left text-sm">
        <caption class="sr-only">
          {{ teacher }} · {{ s('小学教学分工') }}
        </caption>
        <thead class="bg-elevated">
          <tr>
            <th v-for="key in ['班级或教学组', '科目或职责', '原表列名教师']" :key="key" scope="col" class="p-2 sm:p-3">
              {{ s(key) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in assignments" :key="entry.row.id + entry.field" class="border-b border-default">
            <th scope="row" class="p-2 font-medium sm:p-3">
              {{ entry.row.owner }}
            </th>
            <td class="p-2 sm:p-3">
              {{ label(entry.field) }}
            </td>
            <td class="break-words p-2 sm:p-3">
              {{ entry.names.join(' / ') }}
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else role="status" class="text-sm text-muted">
        {{ s('没有匹配的安排') }}
      </p>
    </template>
    <p v-if="!rows.length" role="status">
      {{ s('没有匹配的安排') }}
    </p>
    <details v-if="sources.length" :key="mode" :open="mode === 'teacher' ? !assignments.length : !group" class="rounded border border-default p-3 text-sm">
      <summary class="cursor-pointer font-medium">
        {{ s('原表位置') }}
      </summary>
      <p v-for="source in sources" :key="source" class="mt-2 break-words text-muted">
        {{ source }}
      </p>
      <template v-if="sourceHeadings.length">
        <h3 class="mt-3 font-medium">
          {{ label('Table headings') }}
        </h3>
        <dl class="mt-1 divide-y divide-default">
          <div v-for="entry in sourceHeadings" :key="entry.row.id + entry.field" class="grid grid-cols-2 gap-2 py-2">
            <dt>{{ label(entry.field) }}</dt><dd>{{ entry.value }}</dd>
          </div>
        </dl>
      </template>
    </details>
  </section>
</template>
