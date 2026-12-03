<script setup lang="ts">
import type { TableMetaWithOptions } from '~/types/dashboard'

const { s } = useSmsLocale()

// SMS only supplies metadata and school-specific slots; the host owns CRUD behavior.
const props = defineProps<{ table: string, initialDetailId?: number }>()
const profile = useSmsProfile()
const profileKind = computed(() => ['classes', 'students', 'teachers'].includes(props.table)
  ? props.table as 'classes' | 'students' | 'teachers'
  : null)
function showProfile(id: number) {
  if (profileKind.value) void profile.open(profileKind.value, id)
}
const recognizingAward = ref(false)
const route = useRoute()
const localePath = useLocalePath()
const { can } = useSmsPermission()
const { user } = useAuth()
const requestFetch = useRequestFetch()
const children = props.table === 'students' ? useSmsChildren() : null
if (children) await children.ready
const { data: rawMeta, error, refresh } = await useAsyncData(
  () => `sms:crud-meta:${user.value?.id}:${props.table}`,
  () => requestFetch<TableMetaWithOptions>('/api/dashboard/meta/' + props.table)
)
const meta = computed(() => {
  if (!rawMeta.value) return null
  const value = rawMeta.value
  return {
    ...value,
    label: s(value.label),
    fields: value.fields.map(field => ({
      ...field, label: s(field.label),
      options: field.options?.map(option => ({ ...option, label: s(option.label) }))
    })),
    relationOptions: Object.fromEntries(Object.entries(value.relationOptions ?? {}).map(([key, options]) => [
      key, value.fields.find(field => field.key === key)?.type === 'select'
        ? options.map(option => ({ ...option, label: s(option.label) }))
        : options
    ]))
  }
})
const initialFilters: Record<string, string> = { search: typeof route.query.q === 'string' ? route.query.q : '' }
if (children?.selectedId.value) initialFilters.id = String(children.selectedId.value)
const classOptions = computed(() => [
  { label: s('全部班级'), value: 'all' },
  ...(meta.value?.relationOptions?.classId ?? []).filter(o => o.value !== null).map(o => ({ label: o.label, value: String(o.value) }))
])
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
    <div
      v-if="error"
      class="p-5"
    >
      <UAlert
        color="error"
        :title="s('无法加载此管理页面')"
        :description="extractErrorMessage(error, s('请检查访问权限或重试'))"
      />
      <UButton
        class="mt-3"
        variant="soft"
        @click="refresh()"
      >
        {{ s('重试') }}
      </UButton>
    </div>
    <div
      v-else-if="!meta"
      class="p-5 text-muted"
    >
      {{ s('正在加载…') }}
    </div>
    <DashboardCrudPage
      v-else
      :key="table"
      :meta="meta"
      compact
      server-data
      :initial-filters="initialFilters"
      :allow-seed="false"
      :allow-import="table !== 'students'"
      :submit-disabled="recognizingAward"
      :initial-detail-id="initialDetailId"
      :show-record="profileKind ? showProfile : undefined"
    >
      <template v-if="table === 'studentAwards' || table === 'schoolTrophies'" #form-override="{ form, mode, errors }">
        <SmsAwardForm :meta="meta" :form="form" :mode="mode" :errors="errors" @field="(key, value) => form[key] = value" @busy="recognizingAward = $event" />
      </template>
      <template v-if="table === 'students' && can('awards', 'read')" #detail-after="{ item }">
        <SmsStudentAwardList v-if="item?.id" :key="String(item.id)" :student-id="Number(item.id)" />
      </template>
      <template v-if="$slots.toolbar" #toolbar="actions">
        <slot name="toolbar" v-bind="actions" />
      </template>
      <template
        v-if="table === 'students'"
        #toolbar-append
      >
        <UButton
          v-if="can('students', 'create')"
          variant="soft"
          icon="i-lucide-upload"
          :to="localePath('/sms/students/import')"
        >
          {{ s('批量导入') }}
        </UButton>
        <UButton
          v-if="can('students', 'update')"
          variant="soft"
          icon="i-lucide-arrow-left-right"
          :to="localePath('/sms/students/movements')"
        >
          {{ s('学籍异动') }}
        </UButton>
      </template>
      <template
        v-if="table === 'students'"
        #filters="{ filters, set }"
      >
        <USelect
          :model-value="filters.classId || 'all'"
          :items="classOptions"
          class="w-44"
          :aria-label="s('班级')"
          @update:model-value="set('classId', $event === 'all' ? undefined : String($event))"
        />
        <SmsChildSwitcher
          :model-value="filters.id ? Number(filters.id) : null"
          @update:model-value="set('id', $event ?? undefined)"
        />
      </template>
      <template
        v-if="table === 'students'"
        #table-actions-prepend="{ item }"
      >
        <UButton
          v-if="can('students', 'update')"
          size="xs"
          variant="ghost"
          :to="localePath('/sms/students/movements?studentId=' + item.id)"
        >
          {{ s('异动') }}
        </UButton>
      </template>
    </DashboardCrudPage>
  </div>
</template>
