<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ScoreHero from '@/components/ScoreHero.vue'
import CollectorCard from '@/components/CollectorCard.vue'
import Card from '@/components/ui/Card.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import ResultRow from '@/components/ResultRow.vue'
import { runAllCollectors, computeVisitorId, type CollectorResult } from '@/collectors'
import { evaluateConsistency, type ConsistencyReport } from '@/lib/consistency'
import { RefreshCw } from '@lucide/vue'

type NetworkPayload = {
  ok: boolean
  ip: string
  cf: Record<string, unknown>
  headers: Record<string, string>
  proxyHeaders: Record<string, string>
  intel: Record<string, unknown>
  comingSoon: { key: string; title: string; reason: string }[]
  generatedAt: number
}

type ReportPayload = {
  ok: boolean
  visitorId: string
  hits: number
  uniqueness: number
  uniquenessLabel: string
  fingerprintCount: number
  totalHits: number
}

const loading = ref(true)
const error = ref<string | null>(null)
const results = ref<CollectorResult[]>([])
const network = ref<NetworkPayload | null>(null)
const report = ref<ReportPayload | null>(null)
const consistency = ref<ConsistencyReport | null>(null)
const visitorId = ref<string | null>(null)

const comingSoon = computed(() => network.value?.comingSoon ?? [])

async function run() {
  loading.value = true
  error.value = null
  try {
    const [collectorResults, networkRes] = await Promise.all([
      runAllCollectors(),
      fetch('/api/network').then(async (r) => {
        if (!r.ok) throw new Error(`/api/network ${r.status}`)
        return r.json() as Promise<NetworkPayload>
      }),
    ])

    results.value = collectorResults
    network.value = networkRes

    const id = await computeVisitorId(collectorResults)
    visitorId.value = id

    const cons = evaluateConsistency(collectorResults, networkRes)
    consistency.value = cons

    const nav = collectorResults.find((r) => r.key === 'navigator')
    const ua =
      nav?.status === 'ok'
        ? ((nav.value as { userAgent?: string }).userAgent ?? navigator.userAgent)
        : navigator.userAgent

    const reportRes = await fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId: id,
        consistencyScore: cons.score,
        userAgent: ua,
        components: Object.fromEntries(
          collectorResults.map((r) => [
            r.key,
            { status: r.status, durationMs: r.durationMs, value: r.value },
          ]),
        ),
      }),
    })
    if (!reportRes.ok) throw new Error(`/api/report ${reportRes.status}`)
    report.value = (await reportRes.json()) as ReportPayload
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

onMounted(run)

function checkVariant(status: string) {
  if (status === 'pass') return 'success' as const
  if (status === 'warn') return 'warning' as const
  if (status === 'fail') return 'danger' as const
  return 'secondary' as const
}

function checkLabel(status: string) {
  return ({ pass: '通过', warn: '警告', fail: '异常', unknown: '未知' } as Record<string, string>)[
    status
  ]
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:px-6">
    <ScoreHero
      :score="consistency?.score ?? 0"
      :visitor-id="visitorId"
      :uniqueness-label="report?.uniquenessLabel ?? null"
      :hits="report?.hits ?? null"
      :loading="loading"
    />

    <div class="flex flex-wrap items-center gap-3">
      <Button :disabled="loading" @click="run">
        <RefreshCw class="size-4" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '检测中…' : '重新检测' }}
      </Button>
      <p v-if="error" class="text-sm text-rose-600">{{ error }}</p>
      <p v-else-if="!loading" class="text-sm text-muted-foreground">
        共 {{ results.length }} 项采集 · 指纹库 {{ report?.fingerprintCount ?? '—' }} 个 · 总访问
        {{ report?.totalHits ?? '—' }}
      </p>
    </div>

    <div class="grid gap-6 lg:grid-cols-2">
      <Card title="一致性检查" description="浏览器信号与 IP / 网络信号的交叉验证">
        <div v-if="!consistency" class="text-sm text-muted-foreground">等待结果…</div>
        <div v-else class="space-y-3">
          <div
            v-for="c in consistency.checks"
            :key="c.key"
            class="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3"
          >
            <div class="min-w-0">
              <div class="text-sm font-medium">{{ c.label }}</div>
              <div class="mt-1 text-xs text-muted-foreground break-words">{{ c.detail }}</div>
            </div>
            <Badge :variant="checkVariant(c.status)">{{ checkLabel(c.status) }}</Badge>
          </div>
        </div>
      </Card>

      <Card title="网络 / IP（服务端）" description="来自 Cloudflare Workers 的 request.cf 与 IP 情报">
        <template v-if="network">
          <ResultRow label="访问 IP" :value="network.ip" mono />
          <ResultRow
            label="国家 / 城市"
            :value="
              network.cf?.available
                ? `${(network.cf as any).geo?.country || '—'} / ${(network.cf as any).geo?.city || '—'}`
                : '本地模拟 / 不可用'
            "
          />
          <ResultRow
            label="时区"
            :value="network.cf?.available ? (network.cf as any).geo?.timezone : '—'"
          />
          <ResultRow
            label="ASN / 组织"
            :value="
              network.cf?.available
                ? `AS${(network.cf as any).network?.asn ?? '—'} · ${(network.cf as any).network?.asOrganization || '—'}`
                : '—'
            "
          />
          <ResultRow
            label="HTTP 协议"
            :value="network.cf?.available ? (network.cf as any).network?.httpProtocol : '—'"
          />
          <ResultRow
            label="TCP RTT"
            :value="
              network.cf?.available && (network.cf as any).network?.clientTcpRtt != null
                ? `${(network.cf as any).network.clientTcpRtt} ms`
                : '—'
            "
          />
          <ResultRow
            label="TLS 版本 / 套件"
            :value="
              network.cf?.available
                ? `${(network.cf as any).tls?.version || '—'} / ${(network.cf as any).tls?.cipher || '—'}`
                : '—'
            "
          />
          <ResultRow
            label="TLS 特征摘要"
            :value="network.cf?.available ? (network.cf as any).tls?.featureDigest : '—'"
            mono
          />
          <p class="mt-2 text-xs text-amber-700 dark:text-amber-300">
            {{ network.cf?.available ? (network.cf as any).tls?.note : 'request.cf 不可用' }}
          </p>
          <div class="mt-4 space-y-1 border-t border-border/60 pt-3">
            <div class="text-sm font-medium">IP 情报</div>
            <ResultRow label="来源" :value="(network.intel as any)?.source" />
            <ResultRow label="VPN" :value="(network.intel as any)?.isVpn" />
            <ResultRow label="代理" :value="(network.intel as any)?.isProxy" />
            <ResultRow label="机房" :value="(network.intel as any)?.isDatacenter" />
            <ResultRow label="Tor" :value="(network.intel as any)?.isTor" />
            <p v-if="(network.intel as any)?.note" class="text-xs text-muted-foreground">
              {{ (network.intel as any).note }}
            </p>
          </div>
          <div v-if="Object.keys(network.proxyHeaders || {}).length" class="mt-4 border-t border-border/60 pt-3">
            <div class="mb-2 text-sm font-medium">代理相关请求头</div>
            <pre class="overflow-auto rounded-lg bg-muted/60 p-3 text-xs">{{
              JSON.stringify(network.proxyHeaders, null, 2)
            }}</pre>
          </div>
        </template>
        <div v-else class="text-sm text-muted-foreground">加载中…</div>
      </Card>
    </div>

    <Card title="即将支持 / 需要额外服务器" description="这些项目在纯 Cloudflare Workers 上做不到或需要加购">
      <div class="grid gap-3 md:grid-cols-2">
        <div
          v-for="item in comingSoon"
          :key="item.key"
          class="rounded-lg border border-dashed border-border p-3"
        >
          <div class="flex items-center gap-2">
            <Badge variant="secondary">即将支持</Badge>
            <span class="text-sm font-medium">{{ item.title }}</span>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">{{ item.reason }}</p>
        </div>
      </div>
    </Card>

    <div class="grid gap-6 md:grid-cols-2">
      <CollectorCard v-for="r in results" :key="r.key" :result="r" />
    </div>

    <footer class="pb-8 text-center text-xs text-muted-foreground">
      <p>
        隐私说明：访客 ID 由浏览器信号哈希生成；服务端仅保存指纹哈希与加盐后的 IP
        哈希，不保存明文 IP。本地开发时 request.cf 可能为模拟数据。
      </p>
    </footer>
  </div>
</template>
