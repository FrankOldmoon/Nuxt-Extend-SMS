<script setup lang="ts">
import type { SmsGuardianChild } from '../../composables/useSmsChildren'

const { s } = useSmsLocale()

const model = defineModel<number | null>({ default: null })
const emit = defineEmits<{ select: [child: SmsGuardianChild | null] }>()
const { children, selectedId, ready, pending: loading } = useSmsChildren()
await ready

const value = computed(() => {
  const supplied = children.value.find(child => child.id === model.value)
  return String(supplied?.id ?? selectedId.value ?? '')
})
const options = computed(() => children.value.map(child => ({
  label: `${child.name}（${child.studentNo}${child.className ? ` · ${child.className}` : ''}）`,
  value: String(child.id)
})))

function syncChild(id: string): void {
  const child = children.value.find(item => item.id === Number(id)) ?? null
  selectedId.value = child?.id ?? null
  model.value = child?.id ?? null
  emit('select', child)
}
</script>

<template>
  <div
    v-if="!loading && children.length > 1"
    class="flex items-center gap-2"
  >
    <span class="text-xs text-muted">{{ s('当前子女') }}</span>
    <USelect
      :model-value="value"
      :items="options"
      value-key="value"
      class="w-56"
      @update:model-value="syncChild(String($event))"
    />
  </div>
</template>
