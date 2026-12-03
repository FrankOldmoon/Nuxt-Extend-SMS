<script setup lang="ts">
const props = defineProps<{
  conversationId?: number | null
  initialPrompt?: string
}>()

const localePath = useLocalePath()
const { s } = useSmsLocale()
const idRef = computed(() => props.conversationId ?? null)
const {
  messages,
  currentId,
  title,
  loading,
  submitting,
  error,
  pendingForm,
  pendingApproval,
  latestToolCalls,
  ready,
  send,
  decide,
  submitDraft,
  cancelDraft
} = useSmsChat(idRef)

const input = ref(props.initialPrompt ?? '')
const { can } = useSmsPermission()
const uploading = ref(false)
const certificatePicker = ref<HTMLInputElement | null>(null)
async function registerCertificate(event: Event) {
  const picker = event.target as HTMLInputElement
  const image = picker.files?.[0]
  picker.value = ''
  if (!image || uploading.value || loading.value) return
  uploading.value = true
  const wasNew = !idRef.value
  try {
    const header = new DataView(await image.slice(0, 4).arrayBuffer())
    if (header.byteLength === 4 && header.getUint32(0) === 0x00051607) {
      error.value = '这是 Mac 辅助文件，请选择压缩包中同名的原图（文件名没有 ._ 前缀）。'
      return
    }
    const body = new FormData()
    body.append('files', image)
    const result = await $fetch<{ files: { path: string }[] }>('/api/files/upload', { method: 'POST', body, retry: 0 })
    if (!result.files[0]) throw new Error()
    await send(s('登记这张证书上的获奖记录'), result.files[0].path)
    if (wasNew && currentId.value) await navigateTo(localePath(`/sms/chat/${currentId.value}`), { replace: true })
  } catch (e) {
    error.value = extractErrorMessage(e, s('上传失败，请重试。'))
  } finally {
    uploading.value = false
  }
}
const displayTitle = computed(() => !idRef.value && title.value === '新对话' ? s('新对话') : title.value)
const scroller = ref<HTMLElement | null>(null)

watch(() => props.initialPrompt, (value, previous) => {
  if (!idRef.value && value !== previous) input.value = value ?? ''
})

const examples = [
  '查一下七年级 A 班的学生',
  '把张三加到七年级 A 班',
  '这学期有哪些选课记录？'
]

onMounted(async () => {
  await nextTick()
  scrollToBottom()
})

watch(() => messages.value.length, async () => {
  await nextTick()
  scrollToBottom()
})

function scrollToBottom(): void {
  const element = scroller.value
  if (element) element.scrollTop = element.scrollHeight
}

async function submitMessage(): Promise<void> {
  const text = input.value.trim()
  if (!text || loading.value) return
  const wasNew = !idRef.value
  input.value = ''
  await send(text)
  if (wasNew && currentId.value) {
    await navigateTo(localePath(`/sms/chat/${currentId.value}`), { replace: true })
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void submitMessage()
  }
}

function useExample(text: string): void {
  input.value = text
}

await ready
</script>

<template>
  <div class="flex min-h-0 flex-1">
    <section class="flex min-w-0 flex-1 flex-col">
      <header class="flex items-center gap-3 border-b border-default px-4 py-3">
        <div class="min-w-0 flex-1">
          <h1 class="truncate text-sm font-semibold text-highlighted">
            {{ displayTitle }}
          </h1>
          <p class="text-[11px] text-muted">
            {{ s('基于当前角色与数据范围的 SMS 助手') }}
          </p>
        </div>
      </header>

      <div
        ref="scroller"
        class="min-h-0 flex-1 overflow-y-auto px-4 py-4"
      >
        <div
          v-if="messages.length === 0 && !loading"
          class="mx-auto max-w-xl py-10 text-center"
        >
          <div class="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-primary/10">
            <UIcon
              name="i-lucide-sparkles"
              class="size-5 text-primary"
            />
          </div>
          <h2 class="text-lg font-semibold text-highlighted">
            {{ s('我可以帮你管理学校数据') }}
          </h2>
          <p class="mt-1 text-sm text-muted">
            {{ s('查询学生、班级、选课与监护人；写入操作会先显示表单，确认后再执行。') }}
          </p>
          <div class="mt-5 flex flex-wrap justify-center gap-2">
            <button
              v-for="example in examples"
              :key="example"
              type="button"
              class="rounded-full border border-default bg-default px-3 py-1.5 text-xs text-toned transition-colors hover:border-primary hover:text-primary"
              @click="useExample(s(example))"
            >
              {{ s(example) }}
            </button>
          </div>
        </div>

        <SmsMessageList
          v-else
          :messages="messages"
          :pending-form-id="pendingForm?.draftId ?? null"
          :pending-approval-batch="pendingApproval?.batchId ?? null"
          :submitting="submitting"
          @submit-draft="(draftId, payload) => submitDraft(draftId, payload)"
          @cancel-draft="cancelDraft"
          @decide="decide"
        />

        <div
          v-if="loading"
          class="mt-3 flex items-center gap-2 text-xs text-muted"
        >
          <UIcon
            name="i-lucide-loader-circle"
            class="size-3.5 animate-spin"
          />
          {{ s('正在处理…') }}
        </div>
      </div>

      <div class="border-t border-default px-4 py-3">
        <p
          v-if="error"
          class="mb-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {{ s(error) }}
        </p>

        <div class="flex items-end gap-2 rounded-xl border border-default bg-default px-3 py-2 focus-within:border-primary">
          <template v-if="can('awards', 'create')">
            <input ref="certificatePicker" class="hidden" type="file" accept="image/jpeg,image/png,image/webp" @change="registerCertificate">
            <UButton icon="i-lucide-paperclip" variant="ghost" :title="s('上传获奖证书')" :aria-label="s('上传获奖证书')"
                     :loading="uploading" :disabled="loading || submitting || !!pendingForm || !!input.trim()" @click="certificatePicker?.click()" />
          </template>
          <textarea
            v-model="input"
            rows="1"
            :placeholder="s('描述你要查询或办理的事情…（Enter 发送，Shift+Enter 换行）')"
            class="max-h-40 min-h-6 flex-1 resize-none bg-transparent text-sm text-highlighted outline-none placeholder:text-muted"
            :disabled="loading || uploading"
            @keydown="onKeydown"
          />
          <UButton
            size="sm"
            :loading="loading"
            :disabled="!input.trim() || uploading"
            :aria-label="s('发送')"
            @click="submitMessage"
          >
            <UIcon
              name="i-lucide-send"
              class="size-4"
            />
          </UButton>
        </div>
      </div>
    </section>

    <aside class="hidden w-72 shrink-0 border-l border-default bg-elevated/40 xl:block">
      <SmsContextPanel
        :title="displayTitle"
        :tool-calls="latestToolCalls"
        :pending-form="pendingForm"
      />
    </aside>
  </div>
</template>
