# 环境检测网站（浏览器 / IP 指纹）

部署在 **Cloudflare Workers + Static Assets** 上的指纹与环境检测站。前端 Vue 3 + Vite + Tailwind v4，后端 Hono，数据用 D1 + KV。

## 功能

### 阶段 1 / MVP

- 浏览器采集：UA / Client Hints、navigator、插件、屏幕、时区、语言、硬件、Canvas、WebGL、音频、字体、存储、DNT/GPC、基础自动化检测、WebRTC 泄漏
- `GET /api/network`：访问 IP、`request.cf` 地理/ASN/TLS 特征摘要/HTTP 协议/RTT、请求头、IP 情报
- `POST /api/report`：保存指纹哈希到 D1，返回出现次数与唯一性
- 一致性评分：时区、语言、WebRTC IP、UA vs Client Hints、自动化痕迹等

### 阶段 2 增强

**新增前端采集（取不到则标「不可用」，不伪造）：**

| 模块 | 说明 |
| --- | --- |
| WebGPU | Adapter 信息 / features / limits |
| DOMRect | 元素与 Range 浮点几何哈希 |
| 语音合成 | `speechSynthesis.getVoices()` 列表与哈希 |
| 媒体编解码 | `canPlayType` / MediaSource / mediaCapabilities |
| 权限状态 | `navigator.permissions.query` 多项权限 |
| 无痕模式 | 存储配额 / IndexedDB / Web Storage 启发式 |
| 广告拦截 | 诱饵 DOM + `/pagead/` 路径探测 |
| 谎言/篡改 | 原生函数改写、Canvas/音频多次稳定性、主页面·iframe·Worker 三方一致性 |

**真实性评分：** 在一致性规则上纳入篡改与多源 IP 信号；页面公开每条规则、权重与扣分系数。

**IP 情报多源交叉验证（不依赖新申请密钥）：**

| 来源 | 免密钥 | 用途 |
| --- | --- | --- |
| Cloudflare `request.cf` | 是 | 国家 / ASN / 组织启发式 |
| Tor 官方出口列表 | 是 | Tor 出口判定 |
| [ipwho.is](https://ipwho.is/) | 是 | 地理 / ASN / 组织交叉验证（免费端点无 Security 字段） |
| [proxycheck.io](https://proxycheck.io/) | 是 | 代理 / VPN / 类型（未注册约 100 次/日） |
| [ipapi.is](https://ipapi.is/) | 否（可选） | 配置 `IPAPI_IS_KEY` 时启用 |

页面会标明各数据来源与是否免密钥。无密钥时自动降级，不阻断检测。

**仍明确未实现（Workers 免费套餐做不到）：** JA3/JA4、TCP/IP 指纹、HTTP/2 帧、QUIC、DNS 泄漏。

## 本地运行

```bash
npm install
# 如需允许 workerd / esbuild 安装脚本：
# npm install-scripts approve workerd esbuild

# 生成本地类型（可选）
npm run cf-typegen

# 开发（Vite + Cloudflare Vite plugin，含本地 D1/KV）
npm run db:migrate:local   # 首次本地跑通 /api/report 前需要
npm run dev
```

浏览器打开终端提示的本地地址（一般是 `http://localhost:5173`）。

### D1 迁移

本地开发时，Wrangler / Vite 插件会按 `wrangler.jsonc` 里的 `migrations_dir` 自动应用 `migrations/`。

远程首次部署前：

```bash
npx wrangler d1 create fingerprint-db
# 把返回的 database_id 写进 wrangler.jsonc
npx wrangler d1 migrations apply fingerprint-db --remote
```

### KV

```bash
npx wrangler kv namespace create IP_CACHE
# 把 id 写进 wrangler.jsonc 的 kv_namespaces
```

### Secrets / 环境变量

| 名称 | 位置 | 说明 |
| --- | --- | --- |
| `IP_HASH_SALT` | `vars` 或 secret | 对访问 IP 加盐哈希后再入库 / 作情报缓存键，**生产环境请改成随机长串** |
| `IPAPI_IS_KEY` | secret（可选） | [ipapi.is](https://ipapi.is/) API Key；不配置时使用免密钥源 + CF 启发式 + Tor 列表 |

```bash
npx wrangler secret put IPAPI_IS_KEY
# 如需把盐也做成 secret：
# npx wrangler secret put IP_HASH_SALT
```

Tor 出口列表由 Cron（每 6 小时）拉取到 KV；首次查询 IP 情报时若缓存为空也会尝试拉取。

## 构建与类型检查

```bash
npm run type-check
npm run build-only
# 或
npm run build
```

## 部署到 Cloudflare（本仓库未代你执行）

1. 准备 Cloudflare 账号，安装并登录 Wrangler：`npx wrangler login`
2. 创建 D1、KV，更新 `wrangler.jsonc` 中的 id
3. 应用迁移：`npx wrangler d1 migrations apply fingerprint-db --remote`
4. 配置 `IP_HASH_SALT` / 可选 `IPAPI_IS_KEY`
5. `npm run deploy`

建议绑定自己的域名（Cloudflare 托管），便于后续做 DNS 泄漏子域等增强。

## 项目结构

```
server/           # Hono Worker（/api/*）
src/collectors/   # 各检测项独立模块，并行执行
src/lib/          # 真实性评分（公开权重）
src/views/        # 页面
migrations/       # D1 SQL
wrangler.jsonc    # Workers + Assets + D1 + KV + Cron
```

`assets.run_worker_first` 仅拦截 `/api/*`，静态资源由边缘直接返回。

## 已知限制

- 免费套餐**没有** JA3/JA4；页面展示的是 TLS 字段拼成的特征摘要，并已注明「未实现」。
- TCP/IP、HTTP/2 帧、QUIC 指纹、DNS 泄漏需要额外服务器，仅占位说明。
- `request.cf` 在 `wrangler dev` / 本地可能是模拟或空数据，以部署后为准。
- 住宅代理很难用免费情报源稳定识别；结论偏保守。
- proxycheck.io 免密钥有日配额；命中限制时该源标失败，其它源继续。
- IP **明文不入库**：D1 只存加盐 IP 哈希；KV 情报缓存键亦为哈希，缓存体不含明文 IP。访客 ID 为前端信号的 SHA-256。
- 无痕 / 广告拦截为启发式，不确定时显示 inconclusive / 探测细节，不假装精确。

## 许可证

本项目代码可按 MIT 使用。参考了 FingerprintJS / CreepJS 等 MIT 项目的思路，未整体嵌入其源码。IP 情报来源请遵守各自服务条款并保留页面标注。
