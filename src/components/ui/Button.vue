<script setup lang="ts">
import { cn } from '@/lib/utils'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'default' | 'secondary' | 'outline' | 'ghost'
    size?: 'sm' | 'md' | 'lg'
    disabled?: boolean
    class?: string
  }>(),
  { variant: 'default', size: 'md', disabled: false },
)

const classes = computed(() =>
  cn(
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
    {
      'bg-primary text-primary-foreground hover:bg-primary/90': props.variant === 'default',
      'bg-secondary text-secondary-foreground hover:bg-secondary/80': props.variant === 'secondary',
      'border border-border bg-background hover:bg-accent': props.variant === 'outline',
      'hover:bg-accent': props.variant === 'ghost',
      'h-8 px-3 text-sm': props.size === 'sm',
      'h-10 px-4 text-sm': props.size === 'md',
      'h-11 px-6 text-base': props.size === 'lg',
    },
    props.class,
  ),
)
</script>

<template>
  <button :class="classes" :disabled="disabled">
    <slot />
  </button>
</template>
