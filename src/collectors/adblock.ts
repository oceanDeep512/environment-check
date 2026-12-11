import { runCollector } from './types'

export function collectAdblock() {
  return runCollector(
    'adblock',
    '广告拦截',
    async () => {
      const bait = document.createElement('div')
      bait.className = 'adsbox ad-banner adsbygoogle pub_300x250 pub_300x250m adsbox-bait'
      bait.id = 'ad-banner-bait'
      bait.setAttribute('aria-hidden', 'true')
      bait.style.cssText =
        'position:absolute;left:-10000px;top:-10000px;width:1px;height:1px;pointer-events:none;'
      document.body.appendChild(bait)

      // 给扩展一点时间应用规则
      await new Promise((r) => setTimeout(r, 80))

      const style = getComputedStyle(bait)
      const rect = bait.getBoundingClientRect()
      const baitBlocked =
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0' ||
        rect.width === 0 ||
        (bait.offsetParent === null &&
          style.position !== 'fixed' &&
          style.position !== 'absolute')

      bait.remove()

      // 尝试请求常见广告路径（同源假路径）。被拦截时 fetch 可能失败或被改写。
      let fetchProbe: {
        reachedOrigin: boolean | null
        status: number | null
        detail: string
      } = {
        reachedOrigin: null,
        status: null,
        detail: '未执行',
      }
      try {
        const res = await fetch('/pagead/js/adsbygoogle.js', {
          method: 'GET',
          cache: 'no-store',
          // 同源 404 也算“到达服务器”；被扩展拦截时常表现为 failed
        })
        fetchProbe = {
          reachedOrigin: true,
          status: res.status,
          detail: `到达源站 status=${res.status}（404 预期；说明广告路径请求未被拦截）`,
        }
      } catch (e) {
        fetchProbe = {
          reachedOrigin: false,
          status: null,
          detail: `请求失败：${e instanceof Error ? e.message : String(e)}（可能被扩展拦截，也可能是网络错误）`,
        }
      }

      const pathLikelyBlocked = fetchProbe.reachedOrigin === false
      const detected = baitBlocked || pathLikelyBlocked

      return {
        detected,
        baitBlocked,
        pathLikelyBlocked,
        fetchProbe,
        note: '基于诱饵元素与 /pagead/ 路径探测的启发式；路径失败时无法严格区分拦截器与网络错误。',
      }
    },
    4000,
  )
}
