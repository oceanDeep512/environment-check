import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { networkRoutes } from './routes/network'
import { reportRoutes } from './routes/report'
import { refreshTorExitList } from './services/tor'

type Bindings = {
  DB: D1Database
  IP_CACHE: KVNamespace
  IP_HASH_SALT: string
  IPAPI_IS_KEY?: string
}

const app = new Hono<{ Bindings: Bindings }>()

app.use('/api/*', cors())

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'fingerprint-site',
    time: Date.now(),
  }),
)

app.route('/api', networkRoutes)
app.route('/api', reportRoutes)

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ ok: false, error: 'Not found' }, 404)
  }
  return c.text('Not found', 404)
})

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Bindings, _ctx: ExecutionContext) {
    try {
      await refreshTorExitList(env.IP_CACHE)
    } catch (err) {
      console.error('Tor list refresh failed', err)
    }
  },
} satisfies ExportedHandler<Bindings>
