<script setup lang="ts">
import type { ScheduleRow } from '../../utils/scheduleWeek'

const props = defineProps<{ rows: ScheduleRow[], matches: ScheduleRow[], filtered: boolean }>()
const { s } = useSmsLocale()
const key = (row: ScheduleRow) => JSON.stringify([row.file, row.owner])
const selected = ref('')
const matchedIds = computed(() => new Set(props.matches.map(row => row.id)))
const sheets = computed(() => [...new Map(props.matches.map(row => [key(row), row])).values()])
const sheet = computed(() => sheets.value.find(row => key(row) === selected.value) ?? sheets.value[0])
const cells = computed(() => props.rows.filter(row => sheet.value && key(row) === key(sheet.value))
  .sort((a, b) => a.page - b.page).map(row => ({ row, values: row.detail.split(' | ') })))
const width = computed(() => Math.max(0, ...cells.value.map(item => item.values.length)))
function columnName(index: number): string {
  return (index > 26 ? columnName(Math.floor((index - 1) / 26)) : '') + String.fromCharCode(65 + (index - 1) % 26)
}
</script>

<template>
  <section v-if="sheet" class="min-w-0 space-y-3 rounded-lg border border-default p-4">
    <label class="flex flex-wrap items-center gap-2 text-sm">{{ s('工作表') }}
      <select :value="key(sheet)" class="rounded border border-default bg-default p-2" @change="selected = ($event.target as HTMLSelectElement).value">
        <option v-for="row in sheets" :key="key(row)" :value="key(row)" :selected="key(row) === key(sheet)">{{ row.owner }}</option>
      </select>
    </label>
    <p v-if="filtered" class="text-sm text-muted">
      {{ s('已标出匹配行，保留原表上下文。') }}
    </p>
    <div tabindex="0" class="max-h-[65vh] overflow-auto rounded border border-default">
      <table class="min-w-full border-separate border-spacing-0 text-left text-sm">
        <caption class="sr-only">
          {{ sheet.owner }} · {{ s('走班分配') }}
        </caption>
        <thead class="sticky top-0 z-10 bg-elevated">
          <tr>
            <th scope="col" class="p-2">
              {{ s('原表行号') }}
            </th>
            <th v-for="col in width" :key="col" scope="col" class="p-2">
              {{ columnName(col) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ row, values } in cells" :key="row.id" :class="filtered && matchedIds.has(row.id) ? 'bg-primary/10' : ''">
            <th scope="row" class="whitespace-nowrap border-t border-default p-2 text-muted">
              {{ row.page }}<span v-if="filtered && matchedIds.has(row.id)" class="ml-1 text-primary" :aria-label="s('匹配行')">✓</span>
            </th>
            <td v-for="col in width" :key="col" class="min-w-24 border-s border-t border-default p-2 align-top">
              {{ values[col - 1] }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="break-words text-xs text-muted">
      {{ sheet.file }} · {{ sheet.owner }}
    </p>
  </section>
</template>
