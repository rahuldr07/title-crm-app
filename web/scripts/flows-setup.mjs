import { chromium } from 'playwright'

const BASE = process.env.PREVIEW_URL ?? 'http://localhost:4173'
const ADMIN = 'harry.whitfield@keystoneabstract.com'
const LEAD = 'ashok.s@keystoneabstract.com'
const STAFF = 'uma.sankar@keystoneabstract.com'

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const failures = []
const check = (passed, what) => {
  console.log((passed ? '  ok    ' : '  FAIL  ') + what)
  if (!passed) failures.push(what)
}

async function context(width = 1440) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 500 ? 900 : 844 } })
  await ctx.route((u) => u.pathname.startsWith('/api/'), (r) => r.abort())
  return ctx
}
async function signIn(target, email) {
  const page = 'newPage' in target ? await target.newPage() : target
  if ('newPage' in target) page.on('pageerror', (e) => failures.push(`page error: ${e.message}`))
  await page.evaluate(() => sessionStorage.clear()).catch(() => {})
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded' })
  await page.getByRole('textbox', { name: 'Work Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill('titlecrm-dev')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15000 })
  await page.getByRole('main').waitFor()
  return page
}
async function go(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.getByRole('main').waitFor()
  await page.waitForTimeout(500)
}
const main = (page) => page.getByRole('main').innerText()
async function pick(scope, label, option) {
  await scope.getByRole('combobox', { name: label }).click()
  await scope.page().getByRole('option', { name: option, exact: true }).click()
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)

try {
  console.log('setup checklist')
  const ctx = await context()
  const admin = await signIn(ctx, ADMIN)
  await go(admin, '/settings/company')
  await admin.getByRole('button', { name: 'Open the setup checklist' }).click()
  await admin.waitForTimeout(500)
  check(/Setup checklist.*\d+ of \d+ steps need a look/s.test(await main(admin)), 'the checklist says how many steps need a look')
  await admin.getByRole('button', { name: 'Fix Client promise' }).click()
  await admin.waitForTimeout(500)
  check(new URL(admin.url()).pathname === '/settings/turnaround', 'Fix on the client promise opens SLA and turnaround')

  console.log('a department joins as an on-demand branch')
  await go(admin, '/settings/departments')
  await admin.getByRole('button', { name: '＋ Add department' }).click()
  let d = admin.getByRole('dialog').last()
  await d.getByRole('textbox', { name: 'Name' }).fill('Recording')
  await d.getByRole('button', { name: 'Add department' }).click()
  await admin.waitForTimeout(400)
  const depts = await main(admin)
  check(/Recording/.test(depts) && !/6\. Recording/.test(depts), 'Recording is listed, off to one side, not as pipeline step 6')

  console.log('a stage rename shows on orders')
  await go(admin, '/settings/workflow')
  const box = admin.getByRole('textbox', { name: 'Display name for Title search' })
  await box.fill('Abstract search')
  await box.press('Tab')
  await admin.getByRole('button', { name: 'Save changes' }).click()
  await admin.getByRole('button', { name: 'Save changes' }).waitFor({ state: 'detached' })
  await go(admin, '/orders?q=MGR')
  check(/Abstract search/.test(await main(admin)), 'orders print the renamed stage')

  console.log('a role by module and action, given as cover with an end date')
  await go(admin, '/settings/roles')
  await admin.getByRole('button', { name: '＋ New role' }).click()
  d = admin.getByRole('main')
  await d.getByRole('heading', { name: 'New role' }).waitFor()
  await d.getByRole('button', { name: /^Start from HR:/ }).click()
  await d.getByRole('textbox', { name: 'Name' }).fill('HR approver')
  await d.getByRole('checkbox', { name: /^Payroll, View/ }).uncheck()
  await d.getByRole('checkbox', { name: /^Loans, View/ }).uncheck()
  const said = await d.innerText()
  check(/Leave · View, Edit, Approve, Configure · everyone/.test(said) && !/Payroll ·/.test(said), 'the editor reads the role back by module, without pay')
  await d.getByRole('button', { name: 'Create role' }).click()
  let c = admin.getByRole('dialog', { name: /Create HR approver/ })
  check(/Nothing changes until you give it to someone/.test(await c.innerText()), 'saving shows the impact first')
  await c.getByRole('textbox').last().fill('Cover for HR')
  await c.getByRole('button', { name: 'Create role' }).click()
  await admin.waitForTimeout(400)
  await pick(admin.getByRole('main'), "Change someone's access", 'Uma Sankar')
  d = admin.getByRole('dialog').last()
  await pick(d, 'Second role', 'HR approver')
  await d.getByRole('textbox', { name: 'Second role ends' }).fill('08/30/2026')
  await d.getByRole('textbox', { name: 'Second role ends' }).press('Tab')
  check(/Uma Sankar gains/.test(await d.innerText()), 'the person preview says what Uma gains')
  await d.getByRole('button', { name: 'Save access' }).click()
  c = admin.getByRole('dialog', { name: /Change Uma Sankar/ })
  await c.getByRole('textbox').last().fill('Cover till month end')
  await c.getByRole('button', { name: 'Change access' }).click()
  await admin.waitForTimeout(400)
  check(/Uma Sankar · second role until/.test(await main(admin)), 'Roles lists Uma under HR approver with the end date')

  console.log('Uma signs in and sees the change')
  const uma = await signIn(admin, STAFF)
  const nav = await uma.getByRole('navigation').first().innerText()
  check(/People/.test(nav) && !/Payroll/.test(nav), 'Uma gets People in her menu and no Payroll')
  await go(uma, '/payroll')
  check(/can’t open this screen/i.test(await main(uma)), 'Payroll refuses Uma inline')
  await ctx.close()

  console.log('the lead is refused, staff see only their own alerts')
  const lead = await signIn(await context(), LEAD)
  await go(lead, '/settings/roles')
  check(/you can’t open roles and access/i.test(await main(lead)), 'a lead cannot open Roles')
  const staff = await signIn(await context(), STAFF)
  const bell = staff.getByRole('button', { name: /^Notifications/ })
  await bell.click()
  await staff.waitForTimeout(400)
  const panel = await staff.getByRole('dialog').last().innerText()
  check(!/county link/i.test(panel), 'staff get no county link alert')
  check(!/1970/.test(panel), 'every alert carries a real time')

  console.log('phone')
  const phone = await signIn(await context(390), ADMIN)
  for (const p of ['/settings/roles', '/roles/new', '/settings/setup', '/settings/departments']) {
    await go(phone, p)
    check(!(await wide(phone)), `${p} does not scroll sideways at 390`)
  }
} catch (e) {
  failures.push(`run failed: ${e.message.split('\n').slice(0, 3).join(' ')}`)
} finally {
  await browser.close()
}
console.log(failures.length ? `\n${failures.length} failure(s):\n  ` + failures.join('\n  ') : '\nall setup flows pass')
process.exit(failures.length ? 1 : 0)
