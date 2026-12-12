import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { preview } from 'vite'

const KB = 1024
const LIMIT = { initial: 280 * KB, css: 50 * KB, chunk: 115 * KB, lcp: 2500, cls: 0.05 }
const ROUTES = ['/dash', '/orders', '/mywork', '/reports', '/staff/pd', '/myperf']
const LOADS = 3
const EMAIL = 'harry.whitfield@keystoneabstract.com'
const PASSWORD = 'titlecrm-dev'

const dist = join(import.meta.dirname, '..', 'dist')
const gz = (file) => gzipSync(readFileSync(join(dist, file))).length
const kb = (bytes) => (bytes / KB).toFixed(1) + ' KB'
const failures = []
const slow = []
const check = (what, value, limit, show, misses = failures) => {
  const over = value > limit
  console.log(`${over ? '  FAIL  ' : '  ok    '}${what.padEnd(34)}${show(value).padStart(10)}  ≤ ${show(limit)}`)
  if (over) misses.push(what)
}

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const initial = [...html.matchAll(/<(?:script type="module"|link rel="modulepreload")[^>]*(?:src|href)="\/([^"]+\.js)"/g)]
  .map((m) => m[1])
const assets = readdirSync(join(dist, 'assets')).map((f) => 'assets/' + f)
const chunks = assets.filter((f) => f.endsWith('.js')).map((f) => ({ f, size: gz(f) })).sort((a, b) => b.size - a.size)

console.log('bundle, gzip')
check(`initial JS (${initial.length} files)`, initial.reduce((a, f) => a + gz(f), 0), LIMIT.initial, kb)
check('CSS', assets.filter((f) => f.endsWith('.css')).reduce((a, f) => a + gz(f), 0), LIMIT.css, kb)
for (const c of chunks.filter((c, i) => i === 0 || c.size > LIMIT.chunk)) {
  check(`chunk ${c.f.replace(/^assets\/|-[\w-]{8}\.js$/g, '')}`, c.size, LIMIT.chunk, kb)
}

const server = await preview({ preview: { port: 0 }, logLevel: 'silent' })
const base = server.resolvedUrls.local[0].replace(/\/$/, '')
const browser = await chromium.launch({
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
})

const context = async (session) => {
  const ctx = await browser.newContext()
  await ctx.route((url) => url.pathname.startsWith('/api/'), (r) => r.abort())
  if (session) await ctx.addInitScript((s) => Object.entries(s).forEach(([k, v]) => sessionStorage.setItem(k, v)), session)
  return ctx
}

const measure = async (route, session) => {
  const ctx = await context(session)
  const tab = await ctx.newPage()
  await (await ctx.newCDPSession(tab)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await tab.addInitScript(() => {
    window.__vitals = { lcp: 0, cls: 0, el: '' }
    new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      window.__vitals.lcp = e.startTime
      window.__vitals.el = `${e.element?.tagName ?? '?'}.${String(e.element?.className ?? '').split(' ')[0]} "${(e.element?.textContent ?? '').slice(0, 40)}"`
    }))
      .observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__vitals.cls += e.value }))
      .observe({ type: 'layout-shift', buffered: true })
  })
  await tab.goto(base + route, { waitUntil: 'networkidle' })
  await tab.getByRole('main').waitFor()
  if (new URL(tab.url()).pathname.startsWith('/signin')) throw new Error(`${route} bounced to sign-in`)
  await tab.waitForTimeout(1500)
  const vitals = await tab.evaluate(() => window.__vitals)
  await ctx.close()
  return vitals
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

console.log(`\nlab vitals, 4× CPU, median of ${LOADS} cold loads`)
try {
  const signIn = await context()
  const page = await signIn.newPage()
  await page.goto(base + '/signin', { waitUntil: 'domcontentloaded' })
  await page.getByRole('textbox', { name: 'Work Email' }).fill(EMAIL)
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'))
  const session = await page.evaluate(() => ({ ...sessionStorage }))
  await signIn.close()

  for (const route of ROUTES) {
    const runs = []
    for (let i = 0; i < LOADS; i++) runs.push(await measure(route, session))
    check(`${route} LCP`, median(runs.map((r) => r.lcp)), LIMIT.lcp, (ms) => (ms / 1000).toFixed(2) + ' s', slow)
    if (median(runs.map((r) => r.lcp)) > LIMIT.lcp) runs.forEach((r) => console.log(`        ${(r.lcp / 1000).toFixed(2)} s  ${r.el}`))
    check(`${route} CLS`, median(runs.map((r) => r.cls)), LIMIT.cls, (v) => v.toFixed(3), slow)
  }
} finally {
  await browser.close()
  await server.close()
}

if (slow.length) {
  console.log(`\nlab vitals over budget, reported only: ${slow.join(', ')}`)
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Lab vitals over budget::${slow.join(', ')}`)
}

if (failures.length) {
  console.log(`\nover budget: ${failures.join(', ')}`)
  process.exit(1)
}
console.log('\nwithin budget')
