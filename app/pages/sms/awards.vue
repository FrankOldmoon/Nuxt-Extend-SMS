<script setup lang="ts">
import { awardSheets } from '../../../shared/awardSheets'

definePageMeta({ middleware: 'auth', layout: 'sms' })
const { s } = useSmsLocale()
const { can } = useSmsPermission()
useHead(() => ({ title: s('获奖记录') }))
const route = useRoute()
const table = ref<'studentAwards' | 'schoolTrophies'>(route.query.table === 'schoolTrophies' ? 'schoolTrophies' : 'studentAwards')
const exporting = ref(false)
const error = ref('')

async function exportWorkbook(filters: Record<string, string>, conditions: unknown[], sort: { field: string, order: string } | null, trashed: boolean) {
  if (exporting.value) return
  const sheet = awardSheets.find(sheet => sheet.table === table.value)!
  exporting.value = true
  error.value = ''
  try {
    const query = { ...filters, format: 'json', conditions: JSON.stringify(conditions), trashed,
      sort: sort?.field ?? 'id', order: sort?.order ?? 'asc' }
    const rows = await $fetch<Record<string, string | number | null>[]>('/api/dashboard/data/' + sheet.table + '/export', { query })
    if (rows.length >= 50000) throw new Error(s('导出记录达到上限'))
    const { downloadAwardSheet } = await import('../../utils/exportAwardSheet')
    await downloadAwardSheet(sheet, rows, s('查看附件'))
  } catch (err) {
    error.value = extractErrorMessage(err, s('导出失败，请重试'))
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <main class="flex min-h-0 flex-1 flex-col">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-default p-4">
      <div>
        <h1 class="mb-2 font-semibold">
          {{ s('获奖记录') }}
        </h1>
        <div class="inline-flex gap-1">
          <UButton v-for="(label, key) in { studentAwards: '学生获奖记录', schoolTrophies: '学校奖杯' }" :key="key"
                   size="sm" :aria-pressed="table === key" :variant="table === key ? 'solid' : 'ghost'" @click="table = key">
            {{ s(label) }}
          </UButton>
        </div>
      </div>
    </header>
    <UAlert v-if="error" color="error" :title="error" />
    <SmsCrudPage :key="table" :table="table" :initial-detail-id="(route.query.table ?? 'studentAwards') === table ? Number(route.query.record) || undefined : undefined">
      <template #toolbar="{ openCreate, trashed, filters, conditions, sort }">
        <UButton v-if="can('awards', 'read')" icon="i-lucide-download" variant="outline" :loading="exporting" @click="exportWorkbook(filters, conditions, sort, trashed)">
          {{ s(table === 'studentAwards' ? '导出学生获奖记录' : '导出学校奖杯') }}
        </UButton>
        <UButton v-if="!trashed && can('awards', 'create')" icon="i-lucide-plus" @click="openCreate()">
          {{ s('新增记录') }}
        </UButton>
      </template>
    </SmsCrudPage>
  </main>
</template>
