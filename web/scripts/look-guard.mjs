import { chromium } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'

const BASE = process.env.PREVIEW_URL ?? 'http://localhost:4173'
const DIR = new URL('../.look-guard/', import.meta.url)
const SAVE = process.argv.includes('--save')
const EMAIL = 'harry.whitfield@keystoneabstract.com'
const PASSWORD = 'titlecrm-dev'

const routes = [
  ['commitment', '/commitment', 'Capture'],
  ['commitment-preview', '/commitment?tab=Preview', 'Schedule A'],
  ['commitment-documents', '/commitment?tab=Documents', 'Package'],
]
const widths = [1440, 390]
const themes = ['light', 'dark']

const launchOptions = {
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  timeout: 30_000,
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
}

const still = '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }@media (min-width:820.02px){.tf-app{grid-template-columns:16rem minmax(0,1fr)!important}}.tf-column{margin:0!important;border:0!important;border-radius:0!important}.tf-topbar{height:64px!important;min-height:0!important;padding-block:0!important}'
const unframed = '.tf-topbar { visibility: hidden !important; }'
const unbarred = '@media (max-width: 820px) { .tf-content { padding-bottom: 56px !important; } }'

const browser = await chromium.launch(launchOptions)
const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
await context.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort())
const page = await context.newPage()
await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 15_000 })
await page.getByRole('textbox', { name: 'Work Email' }).fill(EMAIL)
await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
await page.getByRole('button', { name: 'Sign in', exact: true }).click()
await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })

if (SAVE) mkdirSync(DIR, { recursive: true })
const differ = []
let total = 0

async function check(file) {
  const box = await page.getByRole('main').boundingBox()
  const clip = { x: box.x, y: box.y, width: Math.floor(box.width), height: Math.floor(box.height) }
  const shot = await page.screenshot({ fullPage: true, clip, animations: 'disabled', caret: 'hide', style: unframed })
  total++
  if (SAVE) {
    writeFileSync(new URL(file, DIR), shot)
    console.log('saved ' + file)
  } else if (!existsSync(new URL(file, DIR))) {
    differ.push(file)
    console.log(`missing ${file} (run --save)`)
  } else if (!shot.equals(readFileSync(new URL(file, DIR)))) {
    differ.push(file)
    console.log('differs ' + file)
  }
}

for (const [name, path, marker] of routes) {
  for (const width of widths) {
    for (const theme of themes) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 15_000 })
      await page.getByRole('main').getByRole('heading', { name: 'Commitment report' }).first().waitFor({ timeout: 10_000 })
      await page.getByRole('main').getByText(marker, { exact: true }).first().waitFor({ timeout: 10_000 })
      await page.addStyleTag({ content: still + unbarred })
      await page.evaluate((dark) => {
        document.documentElement.dataset.theme = dark ? 'night' : 'day'
        document.body.classList.toggle('dark', dark)
        document.querySelector('.tf-bottomnav')?.remove()
      }, theme === 'dark')
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(500)
      await check(`${name}-${width}-${theme}.png`)
      if (width === 1440) {
        await page.emulateMedia({ media: 'print' })
        await check(`${name}-${width}-${theme}-print.png`)
        await page.emulateMedia({ media: 'screen' })
      }
    }
  }
}

await browser.close()
if (SAVE) {
  console.log(`${total} saved`)
} else {
  console.log(`${total - differ.length} of ${total} unchanged`)
  process.exit(differ.length ? 1 : 0)
}
