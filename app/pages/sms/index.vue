<script setup lang="ts">
definePageMeta({
  redirect: to => ({ path: to.path.replace(/\/$/, '') + '/chat', query: to.query, hash: to.hash })
})
</script>

<template>
  <div />
</template>
