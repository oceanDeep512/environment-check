<script setup lang="ts">
import Card from '@/components/ui/Card.vue'
import Badge from '@/components/ui/Badge.vue'
import type { CollectorResult } from '@/collectors/types'

defineProps<{ result: CollectorResult; class?: string }>()

function variant(status: string) {
  if (status === 'ok') return 'success' as const
  if (status === 'timeout') return 'warning' as const
  if (status === 'unsupported') return 'secondary' as const
  return 'danger' as const
}

function statusLabel(status: string) {
  return (
    {
      ok: '成功',
      error: '失败',
      timeout: '超时',
      unsupported: '不可用',
    } as Record<string, string>
  )[status] || status
}
</script>

<template>
  <Card :title="result.label" :class="$props.class">
    <template #header>
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="text-base font-semibold tracking-tight">{{ result.label }}</h2>
          <p class="text-xs text-muted-foreground">{{ result.key }} · {{ result.durationMs }} ms</p>
        </div>
        <Badge :variant="variant(result.status)">{{ statusLabel(result.status) }}</Badge>
      </div>
    </template>

    <pre
      v-if="result.status === 'ok'"
      class="max-h-72 max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-muted/60 p-3 text-xs leading-relaxed"
    >{{ JSON.stringify(result.value, null, 2) }}</pre>
    <p
      v-else-if="result.status === 'unsupported'"
      class="text-sm text-muted-foreground"
    >
      不可用：{{ result.error || '当前浏览器无法取得该项，未伪造结果' }}
    </p>
    <p v-else class="text-sm text-rose-600 dark:text-rose-300">{{ result.error || '采集失败' }}</p>
  </Card>
</template>
