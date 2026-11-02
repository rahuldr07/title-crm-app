import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.SMOKE_URL ?? 'http://localhost:4173'
const OUT = process.env.SHOTS_DIR ?? 'shots'
const EMAIL = 'harry.whitfield@keystoneabstract.com'
const STAFF = 'uma.sankar@keystoneabstract.com'
const PASSWORD = 'titlecrm-dev'

const gallery = [
  ['gallery', '/gallery', 1440, false],
  ['gallery-dark', '/gallery', 1440, true],
  ['gallery-phone', '/gallery', 420, false],
  ['gallery-phone-dark', '/gallery', 420, true],
]

const shots = process.env.SHOTS_GALLERY ? gallery : [
  ['dash', '/dash', 1440, false],
  ['dash-dark', '/dash', 1440, true],
  ['orders', '/orders', 1440, false],
  ['assignment', '/assign', 1440, false],
  ['reports', '/reports', 1440, false],
  ['company', '/company', 1440, false],
  ['person', '/staff/pd', 1440, false],
  ['person-dark', '/staff/pd', 1440, true],
  ['client', '/clients/MGR', 1440, false],
  ['lead', '/leads/l1', 1440, false],
  ['lead-dark', '/leads/l1', 1440, true],
  ['lead-new', '/leads/new', 1440, false],
  ['dash-phone', '/dash', 420, false],
  ['lead-phone', '/leads/l1', 420, false],
  ['mywork', '/mywork', 1440, false, STAFF],
  ['mywork-dark', '/mywork', 1440, true, STAFF],
  ['mywork-phone', '/mywork', 420, false, STAFF],
  ['myperf', '/myperf', 1440, false, STAFF],
  ['myperf-phone', '/myperf', 420, false, STAFF],
]

const launchOptions = {
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--single-process'],
  timeout: 30_000,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
}

mkdirSync(OUT, { recursive: true })

const accounts = [...new Set(shots.map((s) => s[4] ?? EMAIL))]

for (const email of accounts) {
  const browser = await chromium.launch(launchOptions)
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await context.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort())
  const page = await context.newPage()
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await page.getByRole('textbox', { name: 'Work Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })

  for (const [name, route, width, dark] of shots.filter((s) => (s[4] ?? EMAIL) === email)) {
    await page.setViewportSize({ width, height: width < 700 ? 900 : 1000 })
    await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 15_000 })
    await page.waitForSelector('main', { timeout: 10_000 })
    if (route === '/gallery' && !(await page.locator('#colour').count())) {
      console.error('/gallery exists only in the dev server. Run npm run dev and set SMOKE_URL=http://localhost:5173.')
      await browser.close()
      process.exit(1)
    }
    await page.waitForTimeout(1600)
    await page.evaluate((on) => document.body.classList.toggle('dark', on), dark)
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true })
    console.log(`  ${name.padEnd(14)} ${route}`)
  }
  await browser.close()
}

console.log(`\n${shots.length} screenshots in ${OUT}/`)
