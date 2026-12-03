<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-notifications-preferences' })

const { s } = useSmsLocale()
const localePath = useLocalePath()

const requestFetch = useRequestFetch()
const ssrUser = useAuth().user
const ssrRoute = useRoute()

interface Preference {
  category: string
  muted: boolean
}

const LABELS = computed<Record<string, string>>(() => ({
  attendance: s('考勤'),
  leave: s('请假'),
  finance: s('财务'),
  approval: s('审批'),
  academic: s('教学'),
  system: s('系统')
}))

useHead(() => ({ title: s('SMS 通知偏好') }))

const preferences = ref<Preference[]>([])
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const message = ref('')

async function load(): Promise<void> {
  loading.value = true
  try {
    preferences.value = await requestFetch<Preference[]>('/api/modules/sms/notifications/preferences')
  } catch (err) {
    error.value = err instanceof Error ? err.message : s('加载失败')
  } finally {
    loading.value = false
  }
}

async function toggle(row: Preference): Promise<void> {
  row.muted = !row.muted
  saving.value = true
  error.value = ''
  message.value = ''
  try {
    preferences.value = await requestFetch<Preference[]>('/api/modules/sms/notifications/preferences', {
      method: 'PUT',
      body: { preferences: preferences.value.map(item => ({ category: item.category, muted: item.muted })) }
    })
    message.value = s('偏好已保存')
  } catch (err) {
    row.muted = !row.muted
    error.value = err instanceof Error ? err.message : s('保存失败')
  } finally {
    saving.value = false
  }
}

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:notifications/preferences:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}`,
  async () => {
    await load()
    return {
      preferences: preferences.value,
      loading: loading.value,
      error: error.value
    }
  }
)
if (initialState.value) {
  preferences.value = initialState.value.preferences
  loading.value = initialState.value.loading
  error.value = initialState.value.error
}
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-2xl space-y-4">
      <header class="flex items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('通知偏好') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('静音后该分类不再写入站内信，也不触发外部渠道。') }}
          </p>
        </div>
        <UButton
          size="xs"
          variant="ghost"
          icon="i-lucide-inbox"
          :to="localePath('/sms/notifications')"
        >
          {{ s('返回收件箱') }}
        </UButton>
      </header>

      <p
        v-if="error"
        class="rounded-lg border border-error/40 bg-error/10 p-3 text-xs text-error"
      >
        {{ error }}
      </p>
      <p
        v-if="message"
        class="rounded-lg border border-success/40 bg-success/10 p-3 text-xs text-success"
      >
        {{ message }}
      </p>

      <section class="divide-y divide-default rounded-xl border border-default bg-default">
        <div
          v-for="row in preferences"
          :key="row.category"
          class="flex items-center justify-between p-4"
        >
          <div>
            <p class="text-sm text-highlighted">
              {{ LABELS[row.category] ?? row.category }}
            </p>
            <p class="mt-1 text-xs text-muted">
              {{ row.category }}
            </p>
          </div>
          <USwitch
            :model-value="!row.muted"
            :disabled="saving"
            @update:model-value="toggle(row)"
          />
        </div>
      </section>

      <p
        v-if="!loading && preferences.length === 0"
        class="text-center text-xs text-muted"
      >
        {{ s('暂无可配置分类') }}
      </p>
    </div>
  </div>
</template>
