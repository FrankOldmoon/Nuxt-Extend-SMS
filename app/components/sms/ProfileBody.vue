<script setup lang="ts">
import type { TableMetaWithOptions } from '~/types/dashboard'
import type { SmsProfileKind } from '../../composables/useSmsProfile'

const props = defineProps<{ kind: SmsProfileKind, id: number }>()
const { s } = useSmsLocale()
const request = useRequestFetch()
const { data, error, refresh } = await useAsyncData(
  () => 'sms-profile:' + props.kind + ':' + props.id,
  () => request<{ label: string, fields: TableMetaWithOptions['fields'], values: Record<string, unknown>, groups: SmsProfileKind[] }>(
    '/api/sms/profiles/' + props.kind + '/' + props.id), { getCachedData: () => undefined })
</script>

<template>
  <div class="space-y-3">
    <div v-if="error" class="text-sm">
      {{ s('无法查看此记录') }} <UButton size="xs" variant="ghost" @click="refresh()">
        {{ s('重试') }}
      </UButton>
    </div>
    <template v-else-if="data">
      <h2 class="text-lg font-semibold">
        {{ data.label }}
      </h2>
      <SmsProfileGroup v-for="target in data.groups" :key="target" :kind="kind" :id="id" :target="target" />
      <dl class="divide-y divide-default">
        <template v-for="field in data.fields" :key="field.key">
          <div v-if="data.values[field.key] != null && data.values[field.key] !== ''" class="grid grid-cols-[minmax(6rem,1fr)_2fr] gap-3 py-2 text-sm">
            <dt class="text-muted">
              {{ s(kind === 'studentAwards' && field.key === 'className' ? '登记时班级' : field.label) }}
            </dt>
            <dd><DashboardCellRenderer :field="field" :value="data.values[field.key]" :options="field.options?.map(o => ({ ...o, label: s(o.label) }))" variant="detail" /></dd>
          </div>
        </template>
      </dl>
    </template>
  </div>
</template>
