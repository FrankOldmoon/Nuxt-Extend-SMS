<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: route => `sms-app-${route.params.table}` })

const { s } = useSmsLocale()
const route = useRoute()
const table = computed(() => String(route.params.table ?? ''))
// Only SMS resources belong in this workbench; access is still checked by the host API.
const tables = new Set(['students', 'classes', 'enrollments', 'teachers', 'departmentContacts', 'guardians', 'studentGuardians', 'academicYears', 'terms', 'grades', 'subjects'])
useHead(() => ({ title: s('SMS 基础管理') }))
</script>

<template>
  <SmsCrudPage
    v-if="tables.has(table)"
    :key="table"
    :table="table"
  />
  <div
    v-else
    class="p-5"
  >
    <UAlert
      color="warning"
      :title="s('找不到此学校管理页面')"
    />
  </div>
</template>
