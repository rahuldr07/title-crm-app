import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { assertAuthSecretIsSet } from './auth.js'
import { assertServerRoleIsSafe } from './db/client.js'
import { requireSession, requireWorkspace, type Ctx } from './context.js'
import { preflightRoutes, sessionRoutes } from './routes/session.js'
import { productionRoutes } from './routes/production.js'
import { referenceRoutes } from './routes/reference.js'
import { hrmsRoutes } from './routes/hrms.js'
import { businessRoutes } from './routes/business.js'
import { configRoutes } from './routes/config.js'

const app = new Hono<Ctx>()

app.use(
  '*',
  cors({
    origin: process.env.APP_URL ?? 'http://localhost:5173',
    credentials: true,
  }),
)

app.all('/api/auth/*', (c) => c.json({ error: 'Sign-in is not served by this host.' }, 503))

app.get('/api/health', (c) => c.json({ ok: true }))

app.use('/api/*', requireSession)
app.route('/api', preflightRoutes)
app.use('/api/*', requireWorkspace)

app.route('/api', sessionRoutes)
app.route('/api', productionRoutes)
app.route('/api', referenceRoutes)
app.route('/api', businessRoutes)
app.route('/api/hr', hrmsRoutes)
app.route('/api/config', configRoutes)

const port = Number(process.env.PORT ?? 8787)

export const start = () =>
  Promise.resolve()
    .then(assertAuthSecretIsSet)
    .then(assertServerRoleIsSafe)
    .then(() =>
      serve({ fetch: app.fetch, port }, (info) => {
        console.log(`API listening on http://localhost:${info.port}`)
      }),
    )

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST && !process.env.VERCEL) {
  start().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}

export default app
