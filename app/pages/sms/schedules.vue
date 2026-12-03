<script setup lang="ts">
import { timetableKinds } from '../../utils/scheduleSections'

definePageMeta({
  middleware: ['auth', (to) => {
    const kind = to.query.kind
    const timetable = kind === 'previous' || (typeof kind === 'string' && Object.hasOwn(timetableKinds, kind))
    const path = useLocalePath()(timetable ? '/sms/timetables' : '/sms/calendar')
    return navigateTo({ path, query: to.query, hash: to.hash }, { replace: true })
  }]
})
</script>

<template>
  <div />
</template>
