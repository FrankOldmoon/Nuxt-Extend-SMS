<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: 'sms-classes' })

const { s } = useSmsLocale()
useHead(() => ({ title: s('SMS 班级管理') }))
</script>

<template>
  <SmsCrudPage table="classes" />
</template>
