<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-elections' })

const { s, dateLocale } = useSmsLocale()

const requestFetch = useRequestFetch()
const ssrUser = useAuth().user
const ssrRoute = useRoute()

interface StudentOption {
  id: number
  name: string
  studentNo: string
  className: string | null
  status: string
}

interface TermRow {
  id: number
  name: string
  startDate: string
  endDate: string
}

interface SubjectRow {
  id: number
  code: string
  name: string
  capacity: number | null
}

interface ElectionRow {
  id: number
  studentId: number
  studentName: string | null
  studentNo: string | null
  subjectId: number
  subjectName: string | null
  subjectCapacity: number | null
  termId: number
  termName: string | null
  status: string
  electedAt: string
}

const route = useRoute()
useHead(() => ({ title: s('SMS 选科管理') }))

const terms = ref<TermRow[]>([])
const subjects = ref<SubjectRow[]>([])
const termId = ref('')
const studentQuery = ref('')
const studentResults = ref<StudentOption[]>([])
const selectedStudent = ref<StudentOption | null>(null)
const { selectedId: childId, selectedChild, ready: childrenReady } = useSmsChildren()
const selectedSubjectIds = ref<number[]>([])
const elections = ref<ElectionRow[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const message = ref('')

const termOptions = computed(() => terms.value.map(term => ({
  label: `${term.name}（${term.startDate} ~ ${term.endDate}）`,
  value: String(term.id)
})))

const selectedSet = computed(() => new Set(selectedSubjectIds.value))

let debounce: ReturnType<typeof setTimeout> | null = null

async function searchStudents(text: string): Promise<void> {
  try {
    studentResults.value = await requestFetch<StudentOption[]>('/api/modules/sms/students', {
      query: { q: text, limit: 8 }
    })
  } catch {
    studentResults.value = []
  }
}

function chooseStudent(student: StudentOption): void {
  selectedStudent.value = student
  studentQuery.value = ''
  studentResults.value = []
  void loadElections()
}

function clearStudent(): void {
  selectedStudent.value = null
  selectedSubjectIds.value = []
  void loadElections()
}

/** 家长切换子女时直接带入该子女，选科读写仍由服务端按 guardianStudentIds 校验。 */
function onChildSelect(child: StudentOption | null): void {
  if (!child) return
  selectedStudent.value = child
  void loadElections()
}

function toggleSubject(subjectId: number): void {
  selectedSubjectIds.value = selectedSet.value.has(subjectId)
    ? selectedSubjectIds.value.filter(id => id !== subjectId)
    : [...selectedSubjectIds.value, subjectId]
}

async function loadOptions(): Promise<void> {
  const [termRows, subjectRows] = await Promise.all([
    requestFetch<TermRow[]>('/api/modules/sms/terms', { query: { limit: 100 } }).catch(() => []),
    requestFetch<SubjectRow[]>('/api/modules/sms/subjects', { query: { limit: 200 } }).catch(() => [])
  ])
  terms.value = termRows
  subjects.value = subjectRows
  if (!termId.value && termRows.length > 0) termId.value = String(termRows[termRows.length - 1]!.id)
}

async function loadElections(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const rows = await requestFetch<ElectionRow[]>('/api/modules/sms/elections', {
      query: {
        studentId: selectedStudent.value?.id,
        termId: termId.value || undefined,
        status: 'selected',
        limit: 300
      }
    })
    elections.value = rows
    if (selectedStudent.value) {
      selectedSubjectIds.value = rows
        .filter(row => row.studentId === selectedStudent.value!.id)
        .map(row => row.subjectId)
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : s('选科数据加载失败')
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  error.value = ''
  message.value = ''
  if (!selectedStudent.value) {
    error.value = s('请先选择学生')
    return
  }
  if (!termId.value) {
    error.value = s('请选择学期')
    return
  }
  saving.value = true
  try {
    const result = await requestFetch<{ selected: number, dropped: number }>('/api/modules/sms/elections/batch', {
      method: 'POST',
      body: {
        studentId: selectedStudent.value.id,
        termId: Number(termId.value),
        subjectIds: selectedSubjectIds.value
      }
    })
    message.value = s('已保存：选入 {p0} 门，退课 {p1} 门', { p0: result.selected, p1: result.dropped })
    await loadElections()
  } catch (err) {
    error.value = err instanceof Error ? err.message : s('保存失败')
  } finally {
    saving.value = false
  }
}

onBeforeUnmount(() => {
  if (debounce) clearTimeout(debounce)
})
await childrenReady

// Serialize the complete first view so hydration reuses the server response.
const { data: initialState } = await useAsyncData(
  `sms:page:elections/index:${ssrUser.value?.id ?? 'anonymous'}:${ssrRoute.path}:${JSON.stringify(ssrRoute.query)}:${childId.value ?? 'all'}`,
  async () => {
    selectedStudent.value = selectedChild.value
    await loadOptions()
    const initialId = Number(route.query.studentId)
    if (Number.isSafeInteger(initialId) && initialId > 0) {
      const [student] = await requestFetch<StudentOption[]>('/api/modules/sms/students', {
        query: { studentId: initialId, limit: 1 }
      }).catch(() => [])
      if (student) selectedStudent.value = student
    }
    await loadElections()
    return {
      terms: terms.value,
      subjects: subjects.value,
      termId: termId.value,
      selectedStudent: selectedStudent.value,
      selectedSubjectIds: selectedSubjectIds.value,
      elections: elections.value,
      error: error.value
    }
  }
)
if (initialState.value) {
  terms.value = initialState.value.terms
  subjects.value = initialState.value.subjects
  termId.value = initialState.value.termId
  selectedStudent.value = initialState.value.selectedStudent
  selectedSubjectIds.value = initialState.value.selectedSubjectIds
  elections.value = initialState.value.elections
  error.value = initialState.value.error
}

watch(studentQuery, () => {
  if (debounce) clearTimeout(debounce)
  const text = studentQuery.value.trim()
  if (!text) {
    studentResults.value = []
    return
  }
  debounce = setTimeout(() => void searchStudents(text), 250)
})
watch(termId, () => void loadElections())
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto p-4">
    <div class="mx-auto max-w-5xl space-y-4">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-semibold text-highlighted">
            {{ s('选科管理') }}
          </h1>
          <p class="mt-1 text-xs text-muted">
            {{ s('按学期维护学生选科；提交后未包含的已选科目会自动退课，容量不足会阻止保存。') }}
          </p>
        </div>
        <UButton
          size="xs"
          variant="ghost"
          icon="i-lucide-refresh-cw"
          :loading="loading"
          @click="loadElections()"
        >
          {{ s('刷新') }}
        </UButton>
      </header>
      <SmsChildSwitcher
        v-model="childId"
        @select="onChildSelect"
      />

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

      <section class="space-y-3 rounded-xl border border-default bg-default p-4">
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="space-y-1 text-xs text-muted">
            <span>{{ s('学期') }}</span>
            <USelect
              v-model="termId"
              :items="termOptions"
              value-key="value"
              :placeholder="s('选择学期')"
            />
          </label>
          <div class="relative space-y-1 text-xs text-muted">
            <span>{{ s('学生') }}</span>
            <div
              v-if="selectedStudent"
              class="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-2 py-2"
            >
              <div class="min-w-0">
                <p class="truncate text-sm text-highlighted">
                  {{ selectedStudent.name }}
                  <span class="ml-1 font-mono text-xs text-muted">{{ selectedStudent.studentNo }}</span>
                </p>
                <p class="text-xs text-muted">
                  {{ selectedStudent.className ?? s('未分班') }}
                </p>
              </div>
              <UButton
                size="xs"
                variant="ghost"
                @click="clearStudent()"
              >
                {{ s('重选') }}
              </UButton>
            </div>
            <UInput
              v-else
              v-model="studentQuery"
              icon="i-lucide-search"
              :placeholder="s('搜索姓名或学号')"
              class="w-full"
            />
            <ul
              v-if="!selectedStudent && studentResults.length > 0"
              class="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-default bg-default shadow-lg"
            >
              <li
                v-for="student in studentResults"
                :key="student.id"
              >
                <button
                  type="button"
                  class="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-elevated"
                  @click="chooseStudent(student)"
                >
                  <span>
                    <span class="text-sm text-highlighted">{{ student.name }}</span>
                    <span class="ml-2 font-mono text-muted">{{ student.studentNo }}</span>
                  </span>
                  <span class="text-muted">{{ student.className ?? s('未分班') }}</span>
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div
          v-if="selectedStudent"
          class="space-y-2 border-t border-default pt-3"
        >
          <p class="text-xs text-muted">
            {{ s('可选科目（已选 {p0} 门）', { p0: selectedSubjectIds.length }) }}
          </p>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <button
              v-for="subject in subjects"
              :key="subject.id"
              type="button"
              class="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
              :class="selectedSet.has(subject.id) ? 'border-primary/60 bg-primary/10' : 'border-default hover:border-primary/30'"
              @click="toggleSubject(subject.id)"
            >
              <span class="min-w-0">
                <span class="block truncate text-highlighted">{{ subject.name }}</span>
                <span class="text-xs text-muted">{{ subject.code }}</span>
              </span>
              <span class="flex items-center gap-2">
                <span class="text-[11px] text-muted">
                  {{ subject.capacity === null ? s('不限容量') : s('容量 {p0}', { p0: subject.capacity }) }}
                </span>
                <UIcon
                  v-if="selectedSet.has(subject.id)"
                  name="i-lucide-check"
                  class="size-4 text-primary"
                />
              </span>
            </button>
          </div>
          <p
            v-if="subjects.length === 0"
            class="text-xs text-muted"
          >
            {{ s('当前组织还没有可选科目') }}
          </p>
          <div class="flex items-center gap-2 pt-2">
            <UButton
              :loading="saving"
              :disabled="!termId"
              @click="save()"
            >
              {{ s('保存选科') }}
            </UButton>
            <span class="text-xs text-muted">
              {{ s('保存后以当前勾选为准') }}
            </span>
          </div>
        </div>
        <p
          v-else
          class="text-xs text-muted"
        >
          {{ s('先选择学生，再勾选科目。') }}
        </p>
      </section>

      <section class="space-y-2">
        <h2 class="text-sm font-medium text-highlighted">
          {{ s('当前选科') }}
        </h2>
        <div
          v-if="loading && elections.length === 0"
          class="space-y-2"
        >
          <div
            v-for="index in 4"
            :key="index"
            class="h-12 animate-pulse rounded-lg border border-default bg-elevated/60"
          />
        </div>
        <p
          v-else-if="elections.length === 0"
          class="rounded-xl border border-default bg-default p-6 text-center text-sm text-muted"
        >
          {{ s('该学期暂无选科记录') }}
        </p>
        <div
          v-else
          class="overflow-x-auto rounded-xl border border-default"
        >
          <DashboardBusinessTable
            :items="elections"
            :fields="[{ key: 'studentName', label: s('学生'), type: 'text' }, { key: 'subjectName', label: s('科目'), type: 'text' }, { key: 'termName', label: s('学期'), type: 'text' }, { key: 'status', label: s('状态'), type: 'text' }, { key: 'electedAt', label: s('选课时间'), type: 'text' }]"
          >
            <template #table-studentName="{ item: row }">
              <div class="px-3 py-2">
                <p class="text-highlighted">
                  {{ row.studentName ?? `#${row.studentId}` }}
                </p>
                <p class="font-mono text-xs text-muted">
                  {{ row.studentNo ?? '—' }}
                </p>
              </div>
            </template>
            <template #table-subjectName="{ item: row }">
              <div class="px-3 py-2 text-toned">
                {{ row.subjectName ?? `#${row.subjectId}` }}
              </div>
            </template>
            <template #table-termName="{ item: row }">
              <div class="px-3 py-2 text-xs text-toned">
                {{ row.termName ?? `#${row.termId}` }}
              </div>
            </template>
            <template #table-status="{ item: row }">
              <div class="px-3 py-2">
                <UBadge
                  color="success"
                  variant="soft"
                  size="sm"
                >
                  {{ row.status === 'selected' ? s('已选') : s('已退') }}
                </UBadge>
              </div>
            </template>
            <template #table-electedAt="{ item: row }">
              <div class="px-3 py-2 text-xs text-muted">
                {{ new Date(row.electedAt).toLocaleString(dateLocale, { timeZone: 'Asia/Shanghai', hour12: false }) }}
              </div>
            </template>
          </DashboardBusinessTable>
        </div>
      </section>
    </div>
  </div>
</template>
