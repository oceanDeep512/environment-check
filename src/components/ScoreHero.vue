<script setup lang="ts">
import Badge from '@/components/ui/Badge.vue'
import { shortHash } from '@/lib/utils'

defineProps<{
  score: number
  visitorId: string | null
  uniquenessLabel: string | null
  hits: number | null
  loading: boolean
}>()

function scoreVariant(score: number) {
  if (score >= 85) return 'success' as const
  if (score >= 60) return 'warning' as const
  return 'danger' as const
}

function scoreLabel(score: number) {
  if (score >= 85) return '较好'
  if (score >= 60) return '有告警'
  return '异常较多'
}
</script>

<template>
  <div class="rounded-2xl border border-border bg-gradient-to-br from-card via-card to-primary/5 p-6 shadow-sm">
    <div class="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
      <div class="space-y-3">
        <Badge variant="outline">浏览器 / IP 环境指纹检测 · 阶段 2</Badge>
        <h1 class="text-2xl font-bold tracking-tight md:text-3xl">环境检测报告</h1>
        <p class="max-w-2xl text-sm text-muted-foreground">
          并行采集浏览器指纹、谎言/篡改信号、WebRTC 泄漏与 Cloudflare 边缘网络情报，并按公开权重计算真实性评分。
          部署在 Cloudflare Workers + Static Assets。
        </p>
      </div>
      <div class="flex items-center gap-6">
        <div class="text-center">
          <div class="text-xs text-muted-foreground">真实性评分</div>
          <div class="mt-1 text-4xl font-bold tabular-nums" :class="loading ? 'opacity-40' : ''">
            {{ loading ? '…' : score }}
          </div>
          <Badge v-if="loading" class="mt-2" variant="secondary">检测中</Badge>
          <Badge v-else class="mt-2" :variant="scoreVariant(score)">{{ scoreLabel(score) }}</Badge>
        </div>
        <div class="min-w-0 space-y-1 text-sm">
          <div class="text-muted-foreground">访客 ID</div>
          <div class="font-mono text-xs break-all">{{ visitorId ? shortHash(visitorId, 24) : '—' }}</div>
          <div class="text-muted-foreground">唯一性</div>
          <div>{{ uniquenessLabel || '—' }}<span v-if="hits != null"> · 出现 {{ hits }} 次</span></div>
        </div>
      </div>
    </div>
  </div>
</template>
