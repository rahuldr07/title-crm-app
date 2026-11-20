import { chromium } from 'playwright'
import { setTimeout as sleep } from 'node:timers/promises'

const BASE = process.env.LISTS_URL ?? 'http://localhost:4173'
const DELIVERED = 1500
const OPEN = 40

const failures = []
const report = (passed, what) => {
  console.log((passed ? '  ok    ' : '  FAIL  ') + what)
  if (!passed) failures.push(what)
}
const expect = async (what, test, timeout = 8_000) => {
  const until = Date.now() + timeout
  let passed = await test().catch(() => false)
  while (!passed && Date.now() < until) {
    await sleep(100)
    passed = await test().catch(() => false)
  }
  report(!!passed, what)
}

const number = (i) => `ORD-${String(i).padStart(5, '0')}`

const wire = (i, sent) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  number: number(i),
  client_id: 'c1',
  client_code: 'MGR',
  client_name: 'Meridian Title',
  product_id: 'p1',
  product_code: 'FS',
  product_name: 'Full search',
  client_file_number: null,
  tier: 'standard',
  status: sent ? 'sent' : 'search',
  resume_status: null,
  standing: sent ? 'done' : 'open',
  sla_standing: null,
  property_street: `${i} Main St`,
  property_city: 'Pittsburgh',
  property_state: 'PA',
  property_zip: null,
  county_id: null,
  received_at: new Date(Date.UTC(2025, 0, 1) + i * 3_600_000).toISOString(),
  promise_hours: 48,
  turnaround_hours: 48,
  due_at: new Date(Date.UTC(2025, 0, 3) + i * 3_600_000).toISOString(),
  paused_at: null,
  delivered_at: sent ? new Date(Date.UTC(2025, 0, 3) + i * 3_600_000).toISOString() : null,
  delivery_method: null,
  parcel_number: null,
  effective_on: null,
  instructions: null,
  rate_card_id: null,
  fee: null,
  fee_breakdown: null,
  cancelled_at: null,
  cancelled_by_id: null,
  cancel_reason: null,
  cancel_note: null,
  reopened_at: null,
  reopened_by_id: null,
  reopen_reason: null,
  reopen_note: null,
  lock_version: 1,
  stages: [],
  sent_back: false,
  charge_count: 0,
})

const account = {
  account_id: 'acc-lead',
  tenant_id: '00000000-0000-4000-8000-0000000000aa',
  email: 'lead@example.test',
  name: 'Lena Lead',
  company: 'keystone',
  company_name: 'Keystone Abstract',
  session_id: 's1',
  remember: false,
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  idle_minutes: 60,
  capabilities: ['orders.view', 'orders.view.all', 'orders.move', 'orders.create', 'dashboard.view'],
  withheld: [],
}

const seen = []
const rejected = []
const fingerprint = (p) => [p.get('view'), p.get('sort'), p.get('dir'), p.getAll('client').join(',')].join('|')
const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
const context = await browser.newContext()
await context.route(
  (url) => url.pathname.startsWith('/api/'),
  (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: account })
    if (url.pathname === '/api/orders/list') {
      const p = url.searchParams
      seen.push({ view: p.get('view'), limit: Number(p.get('limit')), offset: Number(p.get('offset') ?? 0), q: p.get('q'), client: p.getAll('client') })
      const refuse = (why) => {
        rejected.push(why)
        return route.fulfill({ status: 422, json: { title: why } })
      }
      if (p.has('after') && p.has('offset')) return refuse('after with offset')
      if (p.getAll('client').some((c) => !/^[0-9a-f-]{36}$/.test(c))) return refuse('client is not an id')
      if (p.has('q') && p.get('q').length < 2) return refuse('short search')
      if (Number(p.get('limit') ?? 25) > 100) return refuse('limit over 100')
      let start = Number(p.get('offset') ?? 0)
      if (p.has('after')) {
        const cursor = JSON.parse(Buffer.from(p.get('after'), 'base64url').toString())
        if (cursor.f !== fingerprint(p)) return refuse('cursor from another query')
        start = cursor.v
      }
      const delivered = p.get('view') === 'delivered'
      const total = delivered ? DELIVERED : OPEN
      const from = start
      const rows = Array.from({ length: Math.max(0, Math.min(Number(p.get('limit') ?? 25), total - from)) }, (_, n) => wire(from + n + 1, delivered))
      const counts = p.get('counts') === 'false' ? null : { view: { all: DELIVERED + OPEN, open: OPEN, late: 0, due_soon: 0, waiting: 0, nobody: 0, delivered: DELIVERED }, stage: {}, due: {}, with: {}, client: {}, product: {}, tier: {}, county: {}, state: {}, signal: {} }
      return route.fulfill({ json: { rows, total, counts, next: from + rows.length < total ? Buffer.from(JSON.stringify({ f: fingerprint(p), v: from + rows.length })).toString('base64url') : null } })
    }
    const near = /^\/api\/orders\/([^/]+)\/neighbours$/.exec(url.pathname)
    if (near) {
      const at = Number(near[1].slice(-12))
      const ref = (i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, number: number(i) })
      return route.fulfill({ json: { prev: at > 1 ? ref(at - 1) : null, next: at < DELIVERED ? ref(at + 1) : null, position: at, total: DELIVERED } })
    }
    if (url.pathname === '/api/orders') seen.push({ legacy: url.search })
    return route.abort()
  },
)
const page = await context.newPage()
page.on('pageerror', (e) => failures.push(`page threw: ${e.message}`))

await page.goto(`${BASE}/orders`, { waitUntil: 'domcontentloaded', timeout: 15_000 })
await expect('the open orders show', async () => (await page.getByRole('main').innerText()).includes(number(1)))
await sleep(500)
const first = seen.filter((r) => !r.legacy)
report(first.length > 0 && first.every((r) => r.limit <= 100), `every list request on /orders asks for at most 100 rows (${first.map((r) => `${r.view}:${r.limit}`).join(', ')})`)
report(first.filter((r) => r.limit > 1 && r.offset === 0).length === 1, 'opening /orders loads one page of rows')
report(!seen.some((r) => r.legacy), 'nothing reads the whole book from GET /api/orders')
await page.getByRole('main').evaluate((el) => el.querySelector('.tf-table-wrap')?.scrollTo(0, 1e6))
await page.evaluate(() => window.scrollTo(0, 1e6))
await expect('the rest of the open queue loads as the end scrolls into view', async () => (await page.getByRole('main').innerText()).includes(number(OPEN)))

seen.length = 0
await page.goto(`${BASE}/orders?pill=delivered&p=41`, { waitUntil: 'domcontentloaded', timeout: 15_000 })
await expect('Delivered reaches an order beyond the first 1,000', async () => (await page.getByRole('main').innerText()).includes(number(1001)))
report(seen.some((r) => r.view === 'delivered' && r.offset === 1000 && r.limit === 25), 'it asked the server for offset 1000, not for the earlier pages')
await expect('the footer counts every delivered order', async () => /1,?500/.test(await page.getByRole('main').innerText()))

await page.getByRole('button', { name: 'Next page' }).click()
await expect('the next page follows', async () => (await page.getByRole('main').innerText()).includes(number(1026)))

seen.length = 0
await page.goto(`${BASE}/orders?pill=delivered`, { waitUntil: 'domcontentloaded', timeout: 15_000 })
await expect('the first delivered page shows', async () => (await page.getByRole('main').innerText()).includes(number(1)))
seen.length = 0
await page.getByLabel(/Search order/).pressSequentially('abc', { delay: 40 })
await expect('a search is asked for once, after the typing stops', async () => seen.filter((r) => r.q === 'abc').length === 1 && !seen.some((r) => r.q && r.q !== 'abc'))
await expect('the search is in the address', async () => page.url().includes('q=abc'))

await page.goto(`${BASE}/orders?pill=delivered`, { waitUntil: 'domcontentloaded', timeout: 15_000 })
await page.getByRole('row', { name: `Open order ${number(7)}` }).click()
await expect('the stepper places the order in the whole list, not the page', async () => (await page.getByRole('main').innerText()).includes('7 of 1500'))
await page.getByRole('button', { name: /Next order in this list/ }).click()
await expect('and steps to the next order', async () => page.url().includes(number(8)))

rejected.length = 0
await page.goto(`${BASE}/orders?cl=Meridian%20Title`, { waitUntil: 'domcontentloaded', timeout: 15_000 })
await expect('a client filter the stores cannot name is sent as given, and the refusal shows the retry line', async () => rejected.includes('client is not an id') && /Could not refresh this list/.test(await page.getByRole('main').innerText()))
rejected.length = 0
await page.goto(`${BASE}/orders?pill=delivered`, { waitUntil: 'domcontentloaded', timeout: 15_000 })
await sleep(500)
report(rejected.length === 0, `the server refused nothing on a plain visit (${rejected.join(', ') || 'no refusals'})`)

await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} failed`)
  process.exit(1)
}
console.log('\nall passed')
