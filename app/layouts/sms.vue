<script setup lang="ts">
const route = useRoute()
const localePath = useLocalePath()
const { canAccessDashboard } = useAuth()
const { can } = useSmsPermission()
const { s } = useSmsLocale()
const { current: profile, back: backProfile, editAction } = useSmsProfile()
function editProfile() {
  const edit = editAction.value
  if (edit) {
    backProfile()
    edit()
  }
}
const paletteOpen = ref(false)

useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })

const navItems = computed(() => [
  { label: 'Chat', to: '/sms/chat', icon: 'i-lucide-messages-square' },
  { label: '学生', to: '/sms/students', icon: 'i-lucide-users' },
  ...(can('teachers', 'read') ? [{ label: '教师', to: '/sms/apps/teachers', icon: 'i-lucide-user-round-check' }] : []),
  { label: '班级', to: '/sms/classes', icon: 'i-lucide-school' },
  { label: '校历', to: '/sms/calendar', icon: 'i-lucide-calendar-days' },
  { label: '课程表', to: '/sms/timetables', icon: 'i-lucide-table-2' },
  { label: '成绩', to: '/sms/scores', icon: 'i-lucide-chart-no-axes-column' },
  { label: '审批', to: '/sms/approvals', icon: 'i-lucide-check-square' },
  { label: '通知', to: '/sms/notifications', icon: 'i-lucide-bell' },
  { label: 'Apps', to: '/sms/apps', icon: 'i-lucide-layout-grid' },
  { label: 'Agents', to: '/sms/agents', icon: 'i-lucide-bot' },
  { label: 'Mobile', to: '/sms/mobile', icon: 'i-lucide-smartphone' }
])

function isActive(to: string): boolean {
  const path = localePath(to)
  if (to === '/sms/apps' && route.path === localePath('/sms/apps/teachers')) return route.path === path
  return route.path === path || route.path.startsWith(`${path}/`)
}
</script>

<template>
  <div class="flex h-dvh overflow-hidden bg-default text-default">
    <aside class="hidden w-64 shrink-0 flex-col border-r border-default bg-elevated/50 md:flex">
      <div class="flex items-center gap-2 px-4 py-4">
        <div class="flex size-8 items-center justify-center rounded-lg bg-primary/10">
          <UIcon
            name="i-lucide-school"
            class="size-4 text-primary"
          />
        </div>
        <div class="min-w-0">
          <p class="truncate text-sm font-semibold text-highlighted">
            SMS
          </p>
          <p class="text-[10px] text-muted">
            Chat · Apps · Agents
          </p>
        </div>
      </div>

      <div class="px-2 pb-2">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-lg border border-default px-2.5 py-2 text-xs text-muted transition-colors hover:border-primary/50 hover:text-highlighted"
          @click="paletteOpen = true"
        >
          <UIcon
            name="i-lucide-search"
            class="size-4"
          />
          {{ s('搜索学生、班级、通知') }}
          <kbd class="ml-auto rounded border border-default px-1 text-[10px]">⌘K</kbd>
        </button>
      </div>

      <nav class="space-y-1 overflow-y-auto px-2">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="localePath(item.to)"
          class="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors"
          :class="isActive(item.to) ? 'bg-primary/10 font-medium text-primary' : 'text-toned hover:bg-elevated'"
        >
          <UIcon
            :name="item.icon"
            class="size-4"
          />
          {{ s(item.label) }}
        </NuxtLink>
      </nav>

      <SmsConversationList />
    </aside>

    <div class="flex min-w-0 flex-1 flex-col">
      <div class="flex shrink-0 items-center justify-end gap-2 border-b border-default px-3 py-2">
        <UButton
          :to="localePath('/sms/workbench')"
          icon="i-lucide-layout-dashboard"
          color="neutral"
          variant="ghost"
          active-variant="soft"
          size="sm"
        >
          {{ s('工作台') }}
        </UButton>
        <AppLanguageSelect
          :codes="['en', 'zh-CN']"
          show-label
        />
        <UButton
          v-if="canAccessDashboard"
          :to="localePath('/dashboard')"
          icon="i-lucide-arrow-left"
          color="neutral"
          variant="soft"
          size="sm"
        >
          {{ s('管理后台') }}
        </UButton>
      </div>
      <header class="flex items-center gap-2 overflow-x-auto border-b border-default px-3 py-2 md:hidden">
        <button
          type="button"
          class="shrink-0 rounded-lg px-2 py-1 text-xs text-toned"
          :aria-label="s('搜索')"
          @click="paletteOpen = true"
        >
          <UIcon
            name="i-lucide-search"
            class="size-4"
          />
        </button>
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="localePath(item.to)"
          class="shrink-0 rounded-lg px-2.5 py-1.5 text-xs"
          :class="isActive(item.to) ? 'bg-primary/10 font-medium text-primary' : 'text-toned'"
        >
          {{ s(item.label) }}
        </NuxtLink>
        <NuxtLink
          :to="localePath('/sms/chat')"
          class="ml-auto shrink-0 rounded-lg px-2 py-1 text-xs text-primary"
        >
          {{ s('新建对话') }}
        </NuxtLink>
      </header>

      <slot />
    </div>

    <UModal :open="!!profile" :title="profile ? s(profileTitles[profile.kind]) : ''"
            :ui="{ content: 'sm:max-w-3xl' }" @update:open="value => { if (!value && profile) backProfile() }">
      <template #body>
        <div v-if="profile" class="space-y-3">
          <div class="flex items-center justify-between">
            <UButton type="button" icon="i-lucide-arrow-left" size="sm" variant="soft" @click="backProfile">
              {{ s('返回') }}
            </UButton>
            <UButton v-if="editAction" size="sm" variant="ghost" @click="editProfile">
              {{ s('编辑') }}
            </UButton>
          </div>
          <Suspense :key="profile.kind + ':' + profile.id">
            <SmsProfileBody :kind="profile.kind" :id="profile.id" />
            <template #fallback>
              <p class="py-4 text-muted">
                {{ s('正在加载…') }}
              </p>
            </template>
          </Suspense>
        </div>
      </template>
    </UModal>
    <SmsCommandPalette v-model:open="paletteOpen" />
  </div>
</template>
