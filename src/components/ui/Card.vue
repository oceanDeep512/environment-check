<script setup lang="ts">
import { cn } from '@/lib/utils'
defineProps<{ class?: string; title?: string; description?: string }>()
</script>

<template>
  <section
    :class="
      cn(
        'min-w-0 overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm',
        $props.class,
      )
    "
  >
    <header v-if="title || description || $slots.header" class="flex flex-col gap-1 border-b border-border/60 px-5 py-4">
      <slot name="header">
        <h2 v-if="title" class="text-base font-semibold tracking-tight">{{ title }}</h2>
        <p v-if="description" class="text-sm text-muted-foreground">{{ description }}</p>
      </slot>
    </header>
    <div class="min-w-0 px-5 py-4">
      <slot />
    </div>
  </section>
</template>
