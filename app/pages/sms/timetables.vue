<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'sms', key: route => route.fullPath.split('#')[0]! })
</script>

<template>
  <SmsScheduleBrowser section="timetables" />
</template>
