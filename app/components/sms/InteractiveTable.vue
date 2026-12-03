<script setup lang="ts">
import type { SmsToolTable } from '../../composables/useSmsChat'
import ResultTable from './ResultTable.vue'

const { s } = useSmsLocale()

const props = withDefaults(defineProps<{
  table: SmsToolTable
  title: string
  linkKey?: string
  rowClickable?: boolean
  selectable?: boolean
  selected?: ReadonlySet<string>
  canEdit?: boolean
  page?: number
  pageCount?: number
  loading?: boolean
  resultLabel?: string
}>(), { page: 1, pageCount: 1, resultLabel: '共' })
const emit = defineEmits<{
  rowClick: [row: Record<string, unknown>]
  rowEdit: [row: Record<string, unknown>]
  toggleRow: [id: string]
  pageChange: [page: number]
  refresh: []
}>()
const expanded = ref(false)
const tableProps = computed(() => ({
  table: props.table,
  linkKey: props.linkKey,
  rowClickable: props.rowClickable,
  selectable: props.selectable,
  selected: props.selected,
  canEdit: props.canEdit
}))
</script>

<template>
  <div>
    <div class="flex items-center justify-between gap-2 text-xs">
      <span class="text-muted">{{ title }} · {{ s('{label} {count} 条', { label: s(resultLabel), count: table.total }) }}</span>
      <div class="flex gap-1">
        <UButton
          size="xs"
          variant="soft"
          icon="i-lucide-expand"
          @click="expanded = true"
        >
          {{ s('查看表格') }}
        </UButton>
        <UButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-lucide-refresh-cw"
          :loading="loading"
          @click="emit('refresh')"
        >
          {{ s('刷新') }}
        </UButton>
      </div>
    </div>
    <ResultTable
      v-bind="tableProps"
      @row-click="emit('rowClick', $event)"
      @row-edit="emit('rowEdit', $event)"
      @toggle-row="emit('toggleRow', $event)"
    />
    <div
      v-if="pageCount > 1"
      class="mt-2 flex items-center justify-between text-xs text-muted"
    >
      <span>{{ s('第 {page} / {pages} 页', { page, pages: pageCount }) }}</span>
      <div class="flex gap-1">
        <UButton
          size="xs"
          variant="ghost"
          :disabled="loading || page <= 1"
          @click="emit('pageChange', page - 1)"
        >
          {{ s('上一页') }}
        </UButton>
        <UButton
          size="xs"
          variant="ghost"
          :disabled="loading || page >= pageCount"
          @click="emit('pageChange', page + 1)"
        >
          {{ s('下一页') }}
        </UButton>
      </div>
    </div>
    <UModal
      v-model:open="expanded"
      :title="title"
      :description="s('{label} {count} 条，可查看详情或按权限编辑。', { label: s(resultLabel), count: table.total })"
      :ui="{ content: 'sm:max-w-6xl' }"
    >
      <template #body>
        <ResultTable
          v-bind="tableProps"
          expanded
          @row-click="emit('rowClick', $event)"
          @row-edit="emit('rowEdit', $event)"
          @toggle-row="emit('toggleRow', $event)"
        />
        <div class="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
          <span>{{ s('第 {page} / {pages} 页', { page, pages: pageCount }) }} · {{ s('{label} {count} 条', { label: s(resultLabel), count: table.total }) }}</span>
          <div class="flex gap-1">
            <UButton
              size="xs"
              variant="ghost"
              :loading="loading"
              @click="emit('refresh')"
            >
              {{ s('刷新') }}
            </UButton>
            <UButton
              size="xs"
              variant="ghost"
              :disabled="loading || page <= 1"
              @click="emit('pageChange', page - 1)"
            >
              {{ s('上一页') }}
            </UButton>
            <UButton
              size="xs"
              variant="ghost"
              :disabled="loading || page >= pageCount"
              @click="emit('pageChange', page + 1)"
            >
              {{ s('下一页') }}
            </UButton>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
