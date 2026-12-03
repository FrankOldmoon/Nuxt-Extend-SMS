<script setup lang="ts">
import type { TableMetaWithOptions } from '~/types/dashboard'

const props = defineProps<{
  readInitialImage?: boolean
  meta: TableMetaWithOptions
  form: Record<string, unknown>
  mode: 'create' | 'update'
  errors: Record<string, string>
}>()
const emit = defineEmits<{ busy: [value: boolean], field: [key: string, value: unknown] }>()
const { s } = useSmsLocale()
const fileKey = props.meta.table === 'studentAwards' ? 'certificate' : 'photo'
const fields = props.meta.fields.filter(field => field.showInForm && field.key !== fileKey)
const attempted = ref(false)
const working = ref(false)
const roster = ref<'empty' | 'invalid' | 'checking' | 'found' | 'missing' | 'error'>('empty')
type StudentMatch = { equivalentChineseName?: boolean, cardNumber: string, className: string | null, englishName: string | null, chineseName: string | null }
const identityKeys = ['cardNumber', 'className', 'englishName', 'chineseName'] as const
const choices = ref<StudentMatch[]>([])
const lookupMessage = ref('')
const looking = ref(false)
let lookupVersion = 0
let lookupTimer: ReturnType<typeof setTimeout> | undefined
let correctedName: 'englishName' | 'chineseName' | undefined
let selectedCard = ''
const recheck = ref(0)
const localePath = useLocalePath()
const { can } = useSmsPermission()
watch([() => props.form.cardNumber, recheck], ([value], _, onCleanup) => {
  if (fileKey !== 'certificate') return
  const cardNumber = String(value ?? '')
  if (!/^202\d{5}$/.test(cardNumber)) {
    roster.value = cardNumber ? 'invalid' : 'empty'
    return
  }
  roster.value = 'checking'
  if (import.meta.server) return
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const { found } = await $fetch<{ found: boolean }>('/api/sms/awards/verify-student', {
        method: 'POST', body: { cardNumber, mode: props.mode }, signal: controller.signal, retry: 0
      })
      if (!controller.signal.aborted) roster.value = found ? 'found' : 'missing'
    } catch { if (!controller.signal.aborted) roster.value = 'error' }
  }, 250)
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
}, { immediate: true, flush: 'sync' })
watch(() => working.value || looking.value || choices.value.length > 0 || (fileKey === 'certificate' && roster.value !== 'found'),
  blocked => emit('busy', blocked), { immediate: true, flush: 'sync' })
const status = ref('')
const picker = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const filename = ref('')
const imageFailed = ref(false)
const uploadedImage = ref<boolean | null>(null)
const lastFill = new Map<string, string>()
const changed = new Set<string>()
const nameReview = ref(false)
let version = 0
const path = computed(() => {
  const value = props.form[fileKey]
  return typeof value === 'string' ? value : (value as { path?: string } | null)?.path || ''
})
const preview = computed(() => path.value && '/api/files/serve/' + path.value.split('/').map(encodeURIComponent).join('/'))
const showImage = computed(() => !imageFailed.value && (uploadedImage.value ?? /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(path.value)))
function drop(event: DragEvent) {
  dragging.value = false
  const files = event.dataTransfer?.files
  if (working.value || !files?.length) return
  if (files.length > 1) {
    status.value = '请一次选择一个附件。'
    return
  }
  void uploadFile(files[0])
}
function write(key: string, value: unknown) {
  emit('field', key, value)
}
function edit(key: string, value: unknown) {
  if (identityKeys.some(k => k === key)) {
    clearTimeout(lookupTimer)
    ++lookupVersion
    looking.value = false
    choices.value = []
    lookupMessage.value = ''
    if (selectedCard && (key === 'englishName' || key === 'chineseName' || key === 'cardNumber')) {
      for (const other of identityKeys) {
        if (other !== key && lastFill.has(other) && props.form[other] === lastFill.get(other)) write(other, null)
        lastFill.delete(other)
      }
      selectedCard = ''
    }
  }
  changed.add(key)
  if (key === 'chineseName') nameReview.value = false
  write(key, value)
  if (fileKey === 'certificate' && (key === 'englishName' || key === 'chineseName')) {
    correctedName = nameKey(value) ? key : undefined
    if (nameKey(value).length >= 2) {
      looking.value = true
      lookupMessage.value = '正在按姓名查询名册…'
      lookupTimer = setTimeout(() => matchStudent(), 500)
    }
  }
}
function resetRecognized() {
  clearTimeout(lookupTimer)
  correctedName = undefined
  for (const [key, value] of lastFill) {
    if (!changed.has(key) && props.form[key] === value) write(key, null)
  }
  ++lookupVersion
  choices.value = []
  looking.value = false
  lookupMessage.value = ''
  selectedCard = ''
  lastFill.clear()
  nameReview.value = false
}
function markMissing(key: string) {
  return attempted.value && !working.value && key !== 'remarks' && !String(props.form[key] ?? '').trim()
}
function selectStudent(student: StudentMatch) {
  for (const key of identityKeys) {
    if (!student[key]) continue
    write(key, student[key])
    changed.delete(key)
    lastFill.set(key, student[key])
  }
  selectedCard = student.cardNumber
  choices.value = []
  nameReview.value = false
  lookupMessage.value = '已按学生名册填写，请核对后登记。'
}
function nameKey(value: unknown) {
  return String(value ?? '').normalize('NFKC').replace(/[\s,，.'’·-]/gu, '').toLowerCase()
}
async function matchStudent() {
  if (fileKey !== 'certificate') return
  clearTimeout(lookupTimer)
  const englishName = correctedName === 'chineseName' ? '' : String(props.form.englishName ?? '').trim()
  const chineseName = correctedName === 'englishName' ? '' : String(props.form.chineseName ?? '').trim()
  if (!englishName && !chineseName) return
  const requestId = ++lookupVersion
  choices.value = []
  looking.value = true
  lookupMessage.value = '正在按姓名查询名册…'
  try {
    const { students } = await $fetch<{ students: StudentMatch[] }>('/api/sms/awards/match-student', {
      method: 'POST', body: { englishName, chineseName, mode: props.mode }, retry: 0
    })
    if (requestId !== lookupVersion) return
    const first = students[0]
    if (!first) {
      lookupMessage.value = '可查看的名册中没有匹配姓名，请核对姓名或输入学号。'
      return
    }
    const conflict = identityKeys.some(key => !(key === 'chineseName' && first.equivalentChineseName)
      && props.form[key] && first[key]
      && nameKey(props.form[key]) !== nameKey(first[key]))
    if (students.length === 1 && !conflict) return selectStudent(first)
    choices.value = students
    lookupMessage.value = students.length > 1 ? '有同名学生，请按班级和学号选择。' : '表单与名册资料有差异，请核对后选择。'
  } catch {
    if (requestId === lookupVersion) lookupMessage.value = '无法按姓名查询名册，请重试或输入学号。'
  } finally {
    if (requestId === lookupVersion) looking.value = false
  }
}
async function recognize(id: number) {
  const result = await $fetch<{ fields: Record<string, string> }>('/api/sms/awards/recognize', {
    method: 'POST', body: { table: props.meta.table, mode: props.mode, path: path.value }, retry: 0
  })
  if (id !== version) return
  for (const field of fields) {
    const value = result.fields[field.key]
    if (!value || changed.has(field.key) || props.form[field.key]) continue
    write(field.key, value)
    lastFill.set(field.key, value)
    if (field.key === 'chineseName') nameReview.value = true
  }
  await matchStudent()
  status.value = lastFill.size ? '请核对识别结果，补填红色栏位。' : '未读到可填写的信息，请对照图片补填。'
}
function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  void uploadFile(file)
}
async function uploadFile(file?: File) {
  if (!file || working.value) return
  const id = ++version
  working.value = true
  status.value = '正在上传附件…'
  let uploaded = false
  try {
    const header = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    if (header[0] === 0 && header[1] === 5 && header[2] === 22 && header[3] === 7) {
      status.value = '这是 Mac 辅助文件，请选择压缩包中同名的原图（文件名没有 ._ 前缀）。'
      return
    }
    const body = new FormData()
    body.append('files', file)
    const response = await $fetch<{ files: { path: string }[] }>('/api/files/upload', { method: 'POST', body, retry: 0 })
    if (id !== version) return
    const saved = response.files[0]
    if (!saved) throw new Error()
    uploaded = true
    resetRecognized()
    write(fileKey, saved.path)
    filename.value = file.name
    imageFailed.value = false
    uploadedImage.value = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'].includes(file.type)
    attempted.value = true
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      status.value = '正在识别图片…'
      await recognize(id)
    } else status.value = '附件已上传，请手动填写。'
  } catch {
    if (id === version) status.value = uploaded ? '图片识别失败，请对照附件补填。' : '上传失败，请重试。'
  } finally {
    if (id === version) working.value = false
  }
}
function remove() {
  resetRecognized()
  filename.value = ''
  uploadedImage.value = null
  imageFailed.value = false
  write(fileKey, null)
  attempted.value = false
  status.value = ''
}
onMounted(async () => {
  if (!props.readInitialImage) return
  if (!path.value) return matchStudent()
  const id = ++version
  attempted.value = true
  working.value = true
  status.value = '正在识别图片…'
  try {
    await recognize(id)
  } catch {
    if (id === version) status.value = '图片识别失败，请对照附件补填。'
  } finally {
    if (id === version) working.value = false
  }
})
onBeforeUnmount(() => {
  clearTimeout(lookupTimer)
  version++
  lookupVersion++
  emit('busy', false)
})
</script>

<template>
  <div class="space-y-4">
    <section class="space-y-2.5" @dragover.prevent @drop.prevent="drop">
      <h3 class="text-sm font-semibold text-highlighted">
        {{ s(fileKey === 'photo' ? '奖杯照片' : '获奖证书或活动照片') }}
      </h3>
      <input ref="picker" type="file" hidden :disabled="working" @change="upload">
      <button v-if="!preview" type="button" :disabled="working"
              class="flex w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:p-5"
              :class="dragging ? 'border-primary bg-primary/10' : 'border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10'"
              @dragenter.prevent="dragging = true" @dragleave.self="dragging = false" @click="picker?.click()">
        <span class="pointer-events-none flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-default text-primary">
          <UIcon name="i-lucide-image-plus" class="size-6" />
        </span>
        <span class="pointer-events-none min-w-0 flex-1">
          <span class="block text-sm font-semibold text-highlighted">{{ s('点击选择或拖入附件') }}</span>
          <span class="mt-1 block text-xs text-muted">{{ s('JPG、PNG、WebP 图片可自动填表') }}</span>
        </span>
        <span class="pointer-events-none inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-inverted">
          <UIcon name="i-lucide-upload" class="size-4" />{{ s('选择文件') }}
        </span>
      </button>
      <div v-else class="overflow-hidden rounded-xl border border-default">
        <a v-if="showImage" :href="preview" target="_blank" rel="noopener" class="block bg-elevated/60 p-2" :aria-label="s('查看原图')">
          <img :src="preview" :alt="s(fileKey === 'photo' ? '奖杯照片' : '获奖证书或活动照片')" class="mx-auto h-44 max-w-full object-contain" @error="imageFailed = true">
        </a>
        <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <a :href="preview" target="_blank" rel="noopener" class="inline-flex min-w-0 max-w-full items-center gap-2 text-sm font-medium text-primary underline-offset-2 hover:underline">
            <UIcon name="i-lucide-external-link" class="size-4 shrink-0" /><span class="truncate">{{ filename || s('查看附件') }}</span>
          </a>
          <div class="flex gap-1">
            <UButton type="button" size="xs" variant="soft" icon="i-lucide-refresh-cw" :disabled="working" @click="picker?.click()">
              {{ s('更换附件') }}
            </UButton>
            <UButton type="button" size="xs" variant="ghost" color="neutral" icon="i-lucide-trash-2" :disabled="working" @click="remove">
              {{ s('移除附件') }}
            </UButton>
          </div>
        </div>
      </div>
      <p v-if="status" role="status" class="flex items-start gap-2 rounded-md bg-elevated/70 px-3 py-2 text-xs text-toned">
        <UIcon :name="working ? 'i-lucide-loader-circle' : 'i-lucide-info'" class="size-4 shrink-0" :class="{ 'animate-spin': working }" />{{ s(status) }}
      </p>
    </section>
    <section v-if="fileKey === 'certificate' && (form.englishName || form.chineseName || lookupMessage)" class="space-y-2">
      <div class="flex flex-wrap items-center gap-2">
        <UButton type="button" size="xs" variant="soft" :disabled="looking || working" @click="matchStudent">
          {{ s('按姓名匹配学生') }}
        </UButton>
        <span role="status" class="text-sm text-toned">{{ s(lookupMessage) }}</span>
      </div>
      <button v-for="student in choices" :key="student.cardNumber" type="button" class="block w-full rounded-md border border-default p-2 text-left text-sm hover:bg-elevated" @click="selectStudent(student)">
        {{ [student.englishName, student.chineseName, student.className, student.cardNumber].filter(Boolean).join(' · ') }}
      </button>
    </section>
    <div v-for="field in fields" :key="field.key" :class="{ 'rounded-md border border-error p-2': markMissing(field.key) || (field.key === 'chineseName' && nameReview) }">
      <DashboardFieldRenderer :field="field" :mode="mode" :model-value="form[field.key]"
                              :error="errors?.[field.key] || (markMissing(field.key) ? s('待补填') : '')" @update:model-value="edit(field.key, $event)" />
      <div v-if="field.key === 'cardNumber'" role="status" class="mt-1 text-sm"
           :class="['missing', 'error', 'invalid'].includes(roster) ? 'text-error' : 'text-muted'">
        <span v-if="roster === 'empty' || roster === 'invalid'">{{ s('请输入以 202 开头的八位学号以核验名册。') }}</span>
        <span v-else-if="roster === 'checking'">{{ s('正在核验学号…') }}</span>
        <span v-else-if="roster === 'found'" class="text-success">{{ s('已在本校名册中找到该学号。') }}</span>
        <span v-else-if="roster === 'missing'">{{ s('本校名册中查不到这个学号。请核对学号；如学生尚未加入，请先补录学生档案。') }}</span>
        <span v-else>{{ s('暂时无法核验名册，请重试。') }}</span>
        <div v-if="roster === 'missing' || roster === 'error'" class="mt-1 flex gap-3">
          <NuxtLink v-if="roster === 'missing' && can('students', 'read')" :to="localePath('/sms/students')" target="_blank" rel="noopener" class="text-primary underline">{{ s('打开学生名册') }}</NuxtLink>
          <button type="button" class="text-primary underline" @click="recheck++">
            {{ s('重新核验') }}
          </button>
        </div>
      </div>
      <button v-if="field.key === 'chineseName' && nameReview" type="button" class="text-sm text-error underline" @click="nameReview = false">
        {{ s('请核对繁体姓名，点此确认') }}
      </button>
    </div>
  </div>
</template>
