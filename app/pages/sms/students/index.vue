<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-students' })

const { s } = useSmsLocale()
useHead(() => ({ title: s('SMS 学生管理') }))
</script>

<template>
  <SmsCrudPage table="students" />
</template>
