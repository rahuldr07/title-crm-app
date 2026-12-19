import { chromium } from 'playwright'
import axe from 'axe-core'
import { readFileSync } from 'node:fs'

const BASE = process.env.SMOKE_URL ?? 'http://localhost:4173'
const DEMO = process.env.SMOKE_DEMO === 'true'
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']
const CSP = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  .headers.flatMap((h) => h.headers)
  .find((h) => h.key === 'Content-Security-Policy').value

const THEMES = process.env.SMOKE_THEMES?.split(',') ?? [
  ...new Set([...readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8').matchAll(/\[data-theme="([a-z-]+)"\] \{/g)].map((m) => m[1])),
]

const ONLY = process.env.SMOKE_ROUTES
const routes = ONLY ? ONLY.split(',') : [
  '/dash', '/orders', '/assign', '/attend', '/payroll', '/counties', '/linkcheck',
  '/reports', '/company', '/leads', '/billing', '/mywork', '/intake',
  '/commitment', '/leave', '/payslips', '/hiring', '/performance', '/petty', '/integ', '/onboard',
  '/signin', '/forgot-password', '/invite', '/reset-password', '/recover', '/myperf', '/mypay', '/team', '/orders/new', '/orders/4192254-2',
  '/leave/calendar', '/loans', '/loans/new', '/loans/L1',
  '/',
  '/payslips/pd',
  '/staff/pd', '/clients/MGR', '/leads/l1', '/leads/new', '/roles/lead', '/roles/new',
  '/settings/appearance', '/billing?tab=Ageing', '/billing?view=invoices', '/billing?view=unbilled', '/billing?m=Jul+2026', '/billing/draft?client=CSS&m=Aug+2026', '/billing/INV-2026-0405', '/billing/nope', '/me/profile', '/settings/notifications',
  '/staff/nobody', '/clients/NOPE', '/leads/nope',
  '/me/time', '/me/time?part=stats', '/me/time?part=leave', '/me/time?part=calendar', '/me/pay', '/me/pay?part=loans', '/me/pay/loans/L1',
  '/approvals', '/time', '/time?tab=Late%20logins', '/people', '/people/pd', '/people/pd?tab=Time', '/people/nobody',
  '/settings/company', '/settings/integrations', '/settings/setup', '/orders/inbox', '/orders/4192254-2/form', '/orders/inbox/seed-hw-0981/form',
  '/settings/holidays', '/settings/departments', '/settings/roles', '/settings/workflow', '/settings/turnaround',
  '/settings/assignment', '/settings/pay', '/settings/products', '/settings/nope',
  '/clients?part=prospects', '/clients?view=prospects', '/clients?view=board', '/clients?add=prospect', '/clients/prospects/l1', '/clients/prospects/nope',
  '/payroll?part=payslips', '/payroll?tab=Leavers', '/counties?f=bad', '/team?part=assign', '/mywork?part=doing',
  '/team?tab=load', '/team?tab=place', '/chat', '/chat/c1',
]

const launchOptions = {
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    ...(process.env.SMOKE_SINGLE_PROCESS === 'true' ? ['--single-process'] : []),
  ],
  timeout: 30_000,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
}

const EMAIL = process.env.SMOKE_EMAIL ?? 'harry.whitfield@keystoneabstract.com'
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'titlecrm-dev'

async function fillSignIn(page) {
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await page.waitForSelector('main input', { timeout: 10_000 })
  await page.locator('main input[type="email"]').fill(EMAIL)
  await page.locator('main input[type="password"]').fill(PASSWORD)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })
}

async function signIn() {
  const browser = await chromium.launch(launchOptions)
  try {
    const page = await browser.newPage()
    await fillSignIn(page)
    return await page.context().storageState()
  } finally {
    await browser.close().catch(() => {})
  }
}

let storageState
try {
  if (!DEMO) storageState = await signIn()
  console.log(`signed in as ${EMAIL}${DEMO ? ' on the demo identity, /api blocked' : ''}\n`)
} catch (e) {
  console.error(
    `could not sign in as ${EMAIL} — ${e.message.split('\n')[0]}\n` +
      'This check drives the real sign-in form, so it needs the API running and ' +
      'the database seeded. See the comment at the top of this file.',
  )
  process.exit(1)
}

let rendered = 0
const problems = []

async function audit(page, route, view) {
  await page.waitForTimeout(200)
  const { violations } = await page.evaluate(
    (values) => window.axe.run(document, { runOnly: { type: 'tag', values } }),
    WCAG,
  )
  for (const v of violations) {
    for (const n of v.nodes) problems.push(`${route} ${view} ${v.id} :: ${n.target.join(' ')}`)
  }
}

for (const route of routes) {
  const browser = await chromium.launch(launchOptions)
  try {
    const context = await browser.newContext({ storageState, viewport: { width: 1440, height: 900 } })
    if (!ONLY) await context.route(BASE + '/**', async (r) => {
      if (r.request().resourceType() !== 'document') return r.fallback()
      const response = await r.fetch()
      await r.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': CSP } })
    })
    await context.addInitScript(() =>
      document.addEventListener('securitypolicyviolation', (e) =>
        console.error(`CSP violation ${e.violatedDirective} ${e.blockedURI}`),
      ),
    )
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(`${route} threw :: ${e.message}`))
    page.on('console', (m) => {
      const text = m.text()
      if (m.type() === 'error' && !/favicon|Failed to load resource|net::ERR/.test(text)) {
        problems.push(`${route} logged :: ${text}`)
      }
    })
    if (DEMO) {
      await context.route('**/api/**', (r) => r.abort())
      await fillSignIn(page)
    }

    await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 15_000 })
    await page.waitForSelector('main', { timeout: 10_000 })
    await page.waitForTimeout(200)

    const text = (await page.locator('main').innerText().catch(() => '')).trim()
    const heading = text.split('\n').filter(Boolean)[0] ?? '(empty)'

    const bounced = route !== '/signin' && new URL(page.url()).pathname === '/signin'

    if (bounced) problems.push(`${route} bounced to the sign-in form`)
    else if (text) rendered++
    else problems.push(`${route} rendered an empty main`)
    console.log(route.padEnd(14) + heading.slice(0, 58))

    await page.evaluate(axe.source)
    for (const width of ['', ' 420px']) {
      if (width) await page.setViewportSize({ width: 420, height: 900 })
      for (const id of THEMES) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), id)
        await audit(page, route, id + width)
      }
    }
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    if (sideways > 0) problems.push(`${route} 420px scrolls sideways by ${sideways}px`)
    const large = await page.evaluate(() => {
      const html = document.documentElement
      const was = html.dataset.density
      html.dataset.text = 'large'
      html.dataset.density = 'compact'
      const over = html.scrollWidth - html.clientWidth
      delete html.dataset.text
      if (!was) delete html.dataset.density
      return over
    })
    if (large > 0) problems.push(`${route} 420px scrolls sideways by ${large}px with Large text and Compact density`)
    if (route === '/orders') {
      const filters = page.getByRole('main').getByRole('button', { name: /^Filters( ·|$)/ })
      if (!(await filters.count())) problems.push(`${route} 420px has no Filters button`)
      else {
        await filters.click()
        const list = page.getByRole('dialog', { name: 'Filters' })
        await list.waitFor({ timeout: 5_000 })
        const facets = await list.getByRole('combobox').count()
        if (facets < 5) problems.push(`${route} 420px Filters panel shows ${facets} filters`)
        const fits = await list.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })
        if (!fits) problems.push(`${route} 420px Filters panel does not fit the screen`)
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        if (wide > 0) problems.push(`${route} 420px scrolls sideways by ${wide}px with the Filters panel open`)
        await page.keyboard.press('Escape')
      }
    }
    if (route === '/reports') {
      await page.goto(`${BASE}/reports?tab=Turnaround`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'Last 90 days' }).first().click()
      const chart = page.getByRole('group', { name: /^Orders delivered each day/ })
      await chart.waitFor()
      const wide = await chart.evaluate((el) => el.scrollWidth - el.clientWidth)
      const bars = await chart.evaluate((el) => Math.min(...[...el.querySelectorAll('i')].map((i) => i.getBoundingClientRect().width)))
      const page90 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      if (wide > 0 || page90 > 0) problems.push(`${route} 420px 90-day chart scrolls sideways`)
      if (bars < 2) problems.push(`${route} 420px 90-day chart bars are ${bars}px wide`)
    }
  } catch (e) {
    problems.push(`${route} failed :: ${e.message.split('\n')[0]}`)
    console.log(route.padEnd(14) + 'FAILED')
  } finally {
    await browser.close().catch(() => {})
  }
}

console.log(`\nrendered: ${rendered}/${routes.length}`)
console.log(`problems: ${problems.length}`)
problems.forEach((p) => console.log('  ' + p))

process.exit(problems.length ? 1 : 0)
