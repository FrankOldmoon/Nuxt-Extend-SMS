<script setup lang="ts">
import type { TableMetaWithOptions } from '~/types/dashboard'
import type { SmsFormUi } from '../../composables/useSmsChat'

const props = defineProps<{ draft: SmsFormUi, submitting?: boolean }>()
const emit = defineEmits<{ submit: [payload: Record<string, unknown>], cancel: [] }>()
const { s } = useSmsLocale()
const table = props.draft.initial?.table === 'schoolTrophies' ? 'schoolTrophies' : 'studentAwards'
const values = reactive<Record<string, unknown>>({ ...props.draft.initial })
const errors = ref<Record<string, string>>({})
const busy = ref(false)
const request = useRequestFetch()
const { data, error, refresh } = await useAsyncData('award-draft-meta-' + props.draft.draftId, () =>
  request<TableMetaWithOptions>('/api/dashboard/meta/' + table))
const meta = computed(() => data.value && ({ ...data.value, fields: data.value.fields.map(f => ({ ...f, label: s(f.label) })) }))
function submit() {
  if (!meta.value || busy.value || props.submitting) return
  errors.value = validateForm(meta.value, values, 'create')
  if (!Object.keys(errors.value).length) emit('submit', { ...values, table })
}
</script>

<template>
  <form class="mt-2 space-y-3 rounded-xl border border-default p-4" @submit.prevent="submit">
    <h3 class="font-medium">
      {{ s(table === 'schoolTrophies' ? '学校奖杯' : '学生获奖记录') }}
    </h3>
    <SmsAwardForm v-if="meta" :meta="meta" :form="values" :errors="errors" mode="create" :read-initial-image="true" @field="(key, value) => values[key] = value" @busy="busy = $event" />
    <UButton v-if="error" type="button" @click="refresh()">
      {{ s('重试') }}
    </UButton>
    <div class="flex gap-2">
      <UButton type="submit" :disabled="!meta || busy || submitting">
        {{ s('确认登记') }}
      </UButton>
      <UButton type="button" variant="ghost" :disabled="submitting" @click="emit('cancel')">
        {{ s('取消') }}
      </UButton>
    </div>
  </form>
</template>
