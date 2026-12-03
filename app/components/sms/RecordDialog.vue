<script setup lang="ts">
import type { TableMetaWithOptions } from '~/types/dashboard'
import { useDialogOpeningClick } from '~/composables/useDialogOpeningClick'
import type { SmsRecordField } from '../../composables/useSmsRecord'
import { formatSmsRecordValue } from '../../composables/useSmsRecord'

const { s } = useSmsLocale()

/**
 * Detail dialog for chat table rows.
 *
 * The record is always fetched by the owning table component through the
 * permission-checked CRUD API; this dialog only renders it and, when the
 * viewer has the update permission, collects the editable fields.
 */
const props = defineProps<{
  open: boolean
  title: string
  record: Record<string, unknown> | null
  fields: SmsRecordField[]
  loading?: boolean
  canEdit?: boolean
  saving?: boolean
  unconfirmed?: boolean
  error?: string
  initialEdit?: boolean
}>()

const emit = defineEmits<{
  'update:open': [boolean]
  'save': [payload: Record<string, unknown>]
  'retry': []
}>()

const editing = ref(props.initialEdit === true && props.canEdit === true)
const content = useDialogOpeningClick(() => props.open)
const validation = ref('')
const values = ref<Record<string, unknown>>({})
const fieldErrors = ref<Record<string, string>>({})
const meta = computed<TableMetaWithOptions>(() => ({
  table: 'sms-record', label: props.title, icon: 'i-lucide-file-text', custom: false,
  features: { softDelete: false, search: [] },
  fields: props.fields.map(field => ({
    key: field.key, label: field.label, type: field.type ?? 'text',
    nullable: !field.required, editable: field.editable !== false,
    showInForm: field.editable !== false, showInTable: false, showInDetail: true,
    validation: field.editable === false ? undefined : { required: field.required },
    options: field.options
  })),
  relationOptions: Object.fromEntries(props.fields.filter(f => f.options).map(f => [f.key, f.options!]))
}))

function resetValues(): void {
  values.value = Object.fromEntries(props.fields.map(field => [field.key, props.record?.[field.key] ?? null]))
  fieldErrors.value = {}
}
resetValues()

watch(() => props.open, (open) => {
  if (!open) return
  editing.value = props.initialEdit === true && props.canEdit === true
  validation.value = ''
  resetValues()
})

// A successful save replaces the record object: leave edit mode and show it.
watch(() => props.record, (record, previous) => {
  editing.value = props.open && !!record && !previous && props.initialEdit === true && props.canEdit === true
  validation.value = ''
  resetValues()
})

function close(): void {
  if (!props.saving) emit('update:open', false)
}

function display(field: SmsRecordField): string {
  return formatSmsRecordValue(field, props.record?.[field.key])
}

function startEdit(): void {
  if (!props.canEdit || !props.record || props.loading) return
  resetValues()
  validation.value = ''
  editing.value = true
}

function submit(): void {
  if (!props.canEdit || !props.record || props.saving) return
  if (props.unconfirmed) {
    emit('save', {})
    return
  }
  fieldErrors.value = validateForm(meta.value, values.value, 'update')
  if (Object.keys(fieldErrors.value).length) return
  const payload: Record<string, unknown> = {}
  for (const field of props.fields) {
    if (field.editable === false) continue
    const raw = String(values.value[field.key] ?? '')
    if (field.type === 'select') {
      if (raw === '') {
        if (field.required) {
          validation.value = s('请选择{field}', { field: field.label })
          return
        }
        payload[field.key] = null
        continue
      }
      const option = field.options?.find(item => String(item.value) === raw)
      payload[field.key] = option ? option.value : raw
      continue
    }
    const text = raw.trim()
    if (!text) {
      if (field.required) {
        validation.value = s('请填写{field}', { field: field.label })
        return
      }
      payload[field.key] = null
      continue
    }
    payload[field.key] = field.type === 'number' ? Number(text) : text
  }
  validation.value = ''
  emit('save', payload)
}
</script>

<template>
  <UModal
    :open="open"
    :title="title"
    :content="content"
    :dismissible="!saving"
    :close="!saving"
    @update:open="!$event && close()"
  >
    <template #body>
      <p
        v-if="loading"
        class="flex items-center gap-1.5 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin"
        />
        {{ s('正在加载详情…') }}
      </p>

      <p
        v-else-if="!record && error"
        class="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
      >
        {{ s(error) }}
      </p>

      <template v-else-if="record">
        <p
          v-if="error"
          class="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {{ s(error) }}
        </p>

        <DashboardCrudDetail
          v-if="!editing"
          :meta="meta"
          :item="record"
        >
          <template
            v-for="field in fields"
            :key="field.key"
            #[`detail-${field.key}`]
          >
            {{ display(field) }}
          </template>
        </DashboardCrudDetail>
        <slot v-if="!editing" name="detail-after" />
        <form
          v-if="editing"
          @submit.prevent="submit"
        >
          <fieldset
            :disabled="saving || unconfirmed"
            :inert="saving || unconfirmed"
          >
            <DashboardCrudForm
              v-model="values"
              :meta="meta"
              mode="update"
              :errors="fieldErrors"
            />
          </fieldset>
        </form>

        <p
          v-if="validation"
          class="mt-2 text-xs text-red-500"
        >
          {{ validation }}
        </p>
      </template>

      <div class="mt-5 flex justify-end gap-2">
        <slot
          v-if="!saving && !unconfirmed"
          name="actions"
        />
        <template v-if="!editing || !record">
          <UButton
            v-if="!record && error && !loading"
            color="neutral"
            variant="soft"
            size="sm"
            @click="emit('retry')"
          >
            {{ s('重试') }}
          </UButton>
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            @click="close"
          >
            {{ s('关闭') }}
          </UButton>
          <UButton
            v-if="canEdit && record"
            icon="i-lucide-pencil"
            size="sm"
            :disabled="loading"
            @click="startEdit"
          >
            {{ s('编辑') }}
          </UButton>
        </template>
        <template v-else>
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            :disabled="saving"
            @click="close"
          >
            {{ s('取消') }}
          </UButton>
          <UButton
            size="sm"
            :loading="saving"
            @click="submit"
          >
            {{ unconfirmed ? s('确认保存结果') : s('保存') }}
          </UButton>
        </template>
      </div>
    </template>
  </UModal>
</template>
