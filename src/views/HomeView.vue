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
  dataSources?: {
    id: string
    label: string
    ok: boolean
    noKey: boolean
    attribution: string
    note?: string
  }[]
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
const dataSources = computed(
  () => network.value?.dataSources ?? (network.value?.intel as { sources?: unknown[] })?.sources ?? [],
)

async function run() {
  loading.value = true
  error.value = null
  report.value = null
  consistency.value = null
  visitorId.value = null

  // 浏览器采集与网络接口彼此独立：任一失败不应丢掉另一侧已有结果
  const collectorsPromise = runAllCollectors()
  const networkPromise = fetch('/api/network').then(async (r) => {
    if (!r.ok) throw new Error(`/api/network ${r.status}`)
    return r.json() as Promise<NetworkPayload>
  })

  const [collectorSettled, networkSettled] = await Promise.allSettled([
    collectorsPromise,
    networkPromise,
  ])

  const errors: string[] = []

  let collectorResults: CollectorResult[] = []
  if (collectorSettled.status === 'fulfilled') {
    collectorResults = collectorSettled.value
    results.value = collectorResults
  } else {
    results.value = []
    errors.push(
      collectorSettled.reason instanceof Error
        ? collectorSettled.reason.message
        : String(collectorSettled.reason),
    )
  }

  let networkRes: NetworkPayload | null = null
  if (networkSettled.status === 'fulfilled') {
    networkRes = networkSettled.value
    network.value = networkRes
  } else {
    network.value = null
    errors.push(
      networkSettled.reason instanceof Error
        ? networkSettled.reason.message
        : String(networkSettled.reason),
    )
  }

  try {
    if (collectorResults.length) {
      const id = await computeVisitorId(collectorResults)
      visitorId.value = id

      const cons = evaluateConsistency(collectorResults, networkRes)
      consistency.value = cons

      if (networkRes) {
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
      }
    }
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e))
  } finally {
    error.value = errors.length ? errors.join('；') : null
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
  <div class="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 overflow-x-hidden px-4 py-8 md:px-6">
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
      <Card title="真实性检查" description="浏览器信号、篡改检测与 IP / 网络信号的交叉验证">
        <div v-if="!consistency" class="text-sm text-muted-foreground">等待结果…</div>
        <div v-else class="space-y-3">
          <div
            v-for="c in consistency.checks"
            :key="c.key"
            class="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3"
          >
            <div class="min-w-0">
              <div class="text-sm font-medium">
                {{ c.label }}
                <span class="ml-2 text-xs font-normal text-muted-foreground">权重 {{ c.weight }}</span>
              </div>
              <div class="mt-1 text-xs text-muted-foreground break-words">{{ c.detail }}</div>
              <div v-if="c.penalty > 0" class="mt-1 text-xs text-amber-700 dark:text-amber-300">
                扣分 {{ c.penalty }}
              </div>
            </div>
            <Badge :variant="checkVariant(c.status)">{{ checkLabel(c.status) }}</Badge>
          </div>
        </div>
      </Card>

      <Card title="网络 / IP（服务端）" description="来自 Cloudflare Workers 的 request.cf 与多源 IP 情报">
        <template v-if="network">
          <ResultRow label="访问 IP" :value="network.ip" mono />
          <ResultRow
            label="国家 / 城市"
            :value="
              (network.cf as any)?.simulated
                ? `本地模拟（不参与评分）：${(network.cf as any).sample?.geo?.country || '—'} / ${(network.cf as any).sample?.geo?.city || '—'}`
                : network.cf?.available
                  ? `${(network.cf as any).geo?.country || '—'} / ${(network.cf as any).geo?.city || '—'}`
                  : '不可用'
            "
          />
          <ResultRow
            label="时区"
            :value="
              (network.cf as any)?.simulated
                ? `本地模拟：${(network.cf as any).sample?.geo?.timezone || '—'}`
                : network.cf?.available
                  ? (network.cf as any).geo?.timezone
                  : '—'
            "
          />
          <ResultRow
            label="ASN / 组织"
            :value="
              (network.cf as any)?.simulated
                ? `本地模拟：AS${(network.cf as any).sample?.network?.asn ?? '—'} · ${(network.cf as any).sample?.network?.asOrganization || '—'}`
                : network.cf?.available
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
            {{
              (network.cf as any)?.simulated
                ? (network.cf as any).note || '本地模拟 request.cf，不参与评分'
                : network.cf?.available
                  ? (network.cf as any).tls?.note
                  : (network.cf as any)?.note || 'request.cf 不可用'
            }}
          </p>
          <div class="mt-4 space-y-1 border-t border-border/60 pt-3">
            <div class="text-sm font-medium">IP 情报汇总</div>
            <ResultRow label="汇总来源" :value="(network.intel as any)?.source" />
            <ResultRow label="VPN" :value="(network.intel as any)?.isVpn" />
            <ResultRow label="代理" :value="(network.intel as any)?.isProxy" />
            <ResultRow label="机房" :value="(network.intel as any)?.isDatacenter" />
            <ResultRow label="Tor" :value="(network.intel as any)?.isTor" />
            <ResultRow
              label="交叉验证"
              :value="(network.intel as any)?.crossCheck?.detail || '—'"
            />
            <p v-if="(network.intel as any)?.note" class="text-xs text-muted-foreground">
              {{ (network.intel as any).note }}
            </p>
          </div>
          <div v-if="dataSources.length" class="mt-4 space-y-2 border-t border-border/60 pt-3">
            <div class="text-sm font-medium">数据来源（标注）</div>
            <div
              v-for="s in dataSources as any[]"
              :key="s.id"
              class="rounded-lg border border-border/50 p-2.5"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-sm font-medium">{{ s.label }}</span>
                <Badge :variant="s.ok ? 'success' : 'secondary'">{{ s.ok ? '已用' : '未用/失败' }}</Badge>
              </div>
              <p class="mt-1 text-xs text-muted-foreground break-words">{{ s.attribution }}</p>
              <p v-if="s.note" class="mt-0.5 text-xs text-muted-foreground">{{ s.note }}</p>
              <p class="mt-0.5 text-[11px] text-muted-foreground">
                {{ s.noKey ? '免密钥公开源' : '可选密钥源' }}
              </p>
            </div>
          </div>
          <div v-if="Object.keys(network.proxyHeaders || {}).length" class="mt-4 border-t border-border/60 pt-3">
            <div class="mb-2 text-sm font-medium">代理相关请求头</div>
            <pre class="max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-muted/60 p-3 text-xs">{{
              JSON.stringify(network.proxyHeaders, null, 2)
            }}</pre>
          </div>
        </template>
        <div v-else class="text-sm text-muted-foreground">加载中…</div>
      </Card>
    </div>

    <Card
      title="评分规则与权重（公开）"
      :description="
        consistency
          ? `总分 100；按权重占比扣分。规则权重合计 ${consistency.maxWeight}`
          : '加载后显示全部规则'
      "
    >
      <div v-if="!consistency" class="text-sm text-muted-foreground">等待结果…</div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[640px] text-left text-sm">
          <thead class="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th class="py-2 pr-3 font-medium">规则</th>
              <th class="py-2 pr-3 font-medium">权重</th>
              <th class="py-2 pr-3 font-medium">说明</th>
              <th class="py-2 font-medium">扣分系数（异常/警告/未知）</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in consistency.rules" :key="r.key" class="border-b border-border/50 align-top">
              <td class="py-2.5 pr-3 font-medium">{{ r.label }}</td>
              <td class="py-2.5 pr-3 tabular-nums">{{ r.weight }}</td>
              <td class="py-2.5 pr-3 text-xs text-muted-foreground">{{ r.description }}</td>
              <td class="py-2.5 text-xs text-muted-foreground">
                {{ r.failFactor }} / {{ r.warnFactor }} / {{ r.unknownFactor }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>

    <Card title="暂不支持 / Workers 免费套餐做不到" description="以下项目未实现，请勿当作已检测通过">
      <div class="grid gap-3 md:grid-cols-2">
        <div
          v-for="item in comingSoon"
          :key="item.key"
          class="rounded-lg border border-dashed border-border p-3"
        >
          <div class="flex items-center gap-2">
            <Badge variant="secondary">未实现</Badge>
            <span class="text-sm font-medium">{{ item.title }}</span>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">{{ item.reason }}</p>
        </div>
      </div>
    </Card>

    <div class="grid min-w-0 gap-6 md:grid-cols-2">
      <CollectorCard v-for="r in results" :key="r.key" :result="r" class="min-w-0" />
    </div>

    <footer class="pb-8 text-center text-xs text-muted-foreground">
      <p>
        隐私说明：访客 ID 由浏览器信号哈希生成；服务端仅保存指纹哈希与加盐后的 IP
        哈希，不保存明文 IP。IP 情报 KV 缓存同样使用哈希键。本地开发时 request.cf 可能为模拟数据。
      </p>
    </footer>
  </div>
</template>
