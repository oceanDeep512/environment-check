<script setup lang="ts">
import { cn } from '@/lib/utils'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'default' | 'secondary' | 'success' | 'warning' | 'danger' | 'outline'
    class?: string
  }>(),
  { variant: 'default' },
)

const classes = computed(() =>
  cn(
    'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
    {
      'bg-primary text-primary-foreground': props.variant === 'default',
      'bg-secondary text-secondary-foreground': props.variant === 'secondary',
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300': props.variant === 'success',
      'bg-amber-500/15 text-amber-700 dark:text-amber-300': props.variant === 'warning',
      'bg-rose-500/15 text-rose-700 dark:text-rose-300': props.variant === 'danger',
      'border border-border text-foreground': props.variant === 'outline',
    },
    props.class,
  ),
)
</script>

<template>
  <span :class="classes"><slot /></span>
</template>
