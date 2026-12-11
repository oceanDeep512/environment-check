<script setup lang="ts">
defineProps<{
  label: string
  value: unknown
  mono?: boolean
}>()

function display(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? '是' : '否'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
</script>

<template>
  <div class="grid grid-cols-[minmax(7rem,12rem)_1fr] gap-3 border-b border-border/50 py-2 text-sm last:border-0">
    <div class="text-muted-foreground">{{ label }}</div>
    <div :class="mono ? 'font-mono text-xs break-all' : 'break-words'">
      <slot>{{ display(value) }}</slot>
    </div>
  </div>
</template>
