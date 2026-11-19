import { chromium } from 'playwright'

const BASE = process.env.PRICING_URL ?? 'http://localhost:5173'
const EMAIL = process.env.PRICING_EMAIL ?? 'ashok.s@keystoneabstract.com'
const PASSWORD = process.env.PRICING_PASSWORD ?? 'titlecrm-dev'
const ADMIN_EMAIL = process.env.PRICING_ADMIN_EMAIL ?? 'harry.whitfield@keystoneabstract.com'

const routes = [
  '/dash', '/orders', '/orders/new', '/orders/4192254-2', '/assign', '/intake',
  '/commitment', '/reports', '/reports?tab=Received&focus=clients', '/attend',
  '/leave', '/loans', '/counties', '/linkcheck', '/mywork', '/myperf', '/mypay', '/team',
  '/company', '/staff/us', '/staff/hw',
  '/me/time', '/me/pay', '/me/pay?part=loans', '/approvals', '/time', '/people', '/people/us', '/people/hw',
  '/orders/inbox', '/team?part=assign',
]

const DOLLARS = /\$\s?\d/
const RUPEES = /\u20B9\s?\d/

const launchOptions = {
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  timeout: 30_000,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
}

const browser = await chromium.launch(launchOptions)
const problems = []

const signIn = async (email, reuse) => {
  const context = reuse ? reuse.context() : await browser.newContext()
  if (!reuse) await context.route('**/api/**', (r) => r.abort())
  const page = reuse ?? (await context.newPage())
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await page.waitForSelector('main input[type="email"]', { timeout: 15_000 })
  await page.locator('main input[type="email"]').fill(email)
  await page.locator('main input[type="password"]').fill(PASSWORD)
  await page.getByRole('button', { name: /^sign in$/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 20_000 })
  console.log(`signed in as ${email}\n`)
  return page
}

const CHARGES = '[data-charge], .tf-timeline__ev[data-kind="charge"]'

const lookOn = (page, patterns) => async (where) => {
  const text = await page
    .evaluate((open) => {
      const main = document.querySelector('main')
      if (!main) return ''
      const orderPage = /^\/orders\/(?!new$)[^/]+$/.test(location.pathname)
      const hidden = orderPage ? [...main.querySelectorAll(open)] : []
      hidden.forEach((el) => el.setAttribute('hidden', ''))
      const seen = main.innerText
      hidden.forEach((el) => el.removeAttribute('hidden'))
      return seen
    }, CHARGES)
    .catch(() => '')
  const hit = text.split('\n').find((line) => patterns.some((p) => p.test(line)))
  if (hit) problems.push(`${where} shows "${hit.trim().slice(0, 80)}"`)
}

const walkTabs = async (page, route, look) => {
  const tabs = page.locator('main [role="tab"]')
  const n = await tabs.count()
  for (let i = 0; i < n; i++) {
    const label = (await tabs.nth(i).innerText()).trim().split('\n')[0]
    await tabs.nth(i).click()
    await page.waitForTimeout(150)
    await look(`${route} › ${label}`)
  }
  return n
}

try {
  const page = await signIn(EMAIL)
  const look = lookOn(page, [DOLLARS])

  for (const route of routes) {
    await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 15_000 })
    await page.waitForSelector('main', { timeout: 15_000 })
    await page.waitForTimeout(300)
    await look(route)
    const n = await walkTabs(page, route, look)
    console.log(route.padEnd(40) + (n ? `${n} tabs` : ''))
  }
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Search' })
  await palette.getByRole('combobox').fill('MGR')
  await palette.getByRole('group', { name: /^Orders/ }).waitFor({ timeout: 5_000 })
  const hit = (await palette.innerText()).split('\n').find((line) => DOLLARS.test(line))
  if (hit) problems.push(`the palette's search for “MGR” shows "${hit.trim().slice(0, 80)}"`)
  console.log('palette search “MGR”')
  await page.context().close()

  const admin = await signIn(ADMIN_EMAIL)
  await admin.goto(BASE + '/company?tab=Roles', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  const pick = async (scope, label, option) => {
    await scope.getByRole('combobox', { name: label }).click()
    await admin.getByRole('option', { name: option, exact: true }).click()
  }
  await admin.getByRole('button', { name: '＋ New role' }).click()
  await admin.waitForURL((u) => u.pathname === '/roles/new', { timeout: 10_000 })
  await admin.getByRole('main').getByRole('button', { name: /^Start from Admin:/ }).click()
  await admin.getByRole('main').getByRole('textbox', { name: 'Name' }).fill('Admin')
  await admin.getByRole('main').getByRole('button', { name: 'Create role' }).click()
  let confirm = admin.getByRole('dialog', { name: /^Create Admin/ })
  await confirm.getByRole('textbox').last().fill('Runs the system without money')
  await confirm.getByRole('button', { name: 'Create role' }).click()
  await confirm.waitFor({ state: 'hidden', timeout: 5_000 })
  await pick(admin.getByRole('main'), "Change someone's access", 'Ashok S')
  const dialog = admin.getByRole('dialog').last()
  await pick(dialog, 'Job role', 'Admin')
  await dialog.getByRole('button', { name: 'Save access' }).click()
  confirm = admin.getByRole('dialog', { name: /^Change Ashok S/ })
  await confirm.getByRole('textbox').last().fill('Runs the system')
  await confirm.getByRole('button', { name: 'Change access' }).click()
  await confirm.waitFor({ state: 'hidden', timeout: 5_000 })
  console.log('gave Ashok S a role with “people” and no money\n')
  await admin.evaluate(() => sessionStorage.clear())
  await signIn(EMAIL, admin)
  await admin.goto(BASE + '/company', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await admin.locator('main [role="tab"]').first().waitFor({ timeout: 15_000 })

  const route = '/company (people without pricing)'
  const n = await walkTabs(admin, route, lookOn(admin, [DOLLARS, RUPEES]))
  console.log(route.padEnd(40) + `${n} tabs`)
  if (!n) problems.push(`${route} showed no tabs`)
  await admin.locator('main [role="tab"]', { hasText: /^Payroll$/ }).click()
  const payroll = await admin.locator('main').innerText()
  if (!payroll.includes('see pricing and invoices'))
    problems.push(`${route} › Payroll did not say it needs “pricing”, so the role change did not take`)
} catch (e) {
  problems.push(`run failed :: ${e.message.split('\n')[0]}`)
} finally {
  await browser.close().catch(() => {})
}

console.log(`\nproblems: ${problems.length}`)
problems.forEach((p) => console.log('  ' + p))
process.exit(problems.length ? 1 : 0)
