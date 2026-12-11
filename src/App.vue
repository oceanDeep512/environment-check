<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<template>
  <div class="min-h-screen bg-background text-foreground">
    <header class="border-b border-border/80 bg-card/60 backdrop-blur">
      <div class="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 md:px-6">
        <div class="flex items-center gap-2 font-semibold">
          <span class="inline-flex size-7 items-center justify-center rounded-md bg-primary text-xs text-primary-foreground">FP</span>
          <span>环境检测</span>
        </div>
        <div class="text-xs text-muted-foreground">Cloudflare Workers · Vue 3 · Hono</div>
      </div>
    </header>
    <RouterView />
  </div>
</template>
