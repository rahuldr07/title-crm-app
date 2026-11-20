export const config = {
  runtime: 'nodejs',
}

type Handler = (req: Request) => Response | Promise<Response>

let ready: Promise<{ handler: Handler; check: () => Promise<void> }> | null = null
let roleChecked: Promise<void> | null = null

const load = () =>
  (ready ??= Promise.all([
    import('hono/vercel'),
    // eslint-disable-next-line no-restricted-syntax -- Vercel's Node runtime resolves only .js specifiers
    import('../server/index.js'),
    // eslint-disable-next-line no-restricted-syntax -- Vercel's Node runtime resolves only .js specifiers
    import('../server/db/client.js'),
    // eslint-disable-next-line no-restricted-syntax -- Vercel's Node runtime resolves only .js specifiers
    import('../server/auth.js'),
  ]).then(([{ handle }, app, db, auth]) => ({
    handler: handle(app.default),
    check: () => (roleChecked ??= Promise.resolve().then(auth.assertAuthSecretIsSet).then(db.assertServerRoleIsSafe)),
  })))

const isConfigured = () => Boolean(process.env.APP_DATABASE_URL)

const unavailable = (error: string) => Response.json({ error }, { status: 503 })

const serve = async (req: Request): Promise<Response> => {
  const { pathname } = new URL(req.url)
  if (pathname.startsWith('/api/auth/')) return unavailable('Sign-in is not served by this host.')
  if (pathname !== '/api/health' && !isConfigured()) return unavailable('APP_DATABASE_URL is not set on this deployment.')
  try {
    const { handler, check } = await load()
    if (pathname !== '/api/health') await check()
    return handler(req)
  } catch (e) {
    ready = null
    roleChecked = null
    return unavailable(e instanceof Error ? e.message : 'The API could not start')
  }
}

export const GET = serve
export const POST = serve
export const PUT = serve
export const PATCH = serve
export const DELETE = serve
export const OPTIONS = serve
export const HEAD = serve
