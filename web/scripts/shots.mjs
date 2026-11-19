import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.SMOKE_URL ?? 'http://localhost:4173'
const OUT = process.env.SHOTS_DIR ?? 'shots'
const EMAIL = 'harry.whitfield@keystoneabstract.com'
const STAFF = 'uma.sankar@keystoneabstract.com'
const LEAD = 'ashok.s@keystoneabstract.com'
const PASSWORD = 'titlecrm-dev'

const picker = (page) => page.getByRole('combobox', { name: /^Assign .+ manually$/ }).first()

const acts = {
  trace: async (page) => {
    await page.locator('tbody tr').first().click()
    await page.getByRole('dialog').waitFor()
  },
  picker: async (page) => {
    await picker(page).click()
    await page.getByRole('listbox').waitFor()
  },
  override: async (page) => {
    await picker(page).click()
    await page.getByRole('option').and(page.locator(':not([aria-disabled="true"])')).first().click()
    await page.getByRole('dialog').waitFor()
  },
  rule: async (page) => {
    await page.getByRole('button', { name: /Add rule/ }).click()
    await page.getByRole('dialog').waitFor()
  },
  invoice: async (page) => {
    await page.getByRole('main').getByRole('button', { name: 'Actions for Billing' }).click()
    await page.getByRole('menuitem', { name: 'New invoice for one client' }).click()
    await page.getByRole('dialog').waitFor()
  },
  payment: async (page) => {
    await page.getByRole('button', { name: 'Record payment' }).first().click()
    await page.getByRole('dialog').waitFor()
  },
  leave: async (page) => {
    await page.getByRole('button', { name: 'Apply for leave' }).first().click()
    await page.getByRole('dialog').waitFor()
  },
  opening: async (page) => {
    await page.getByRole('button', { name: 'Actions for Hiring' }).click()
    await page.getByRole('menuitem', { name: 'New opening' }).click()
    await page.getByRole('dialog').waitFor()
  },
  approve: async (page) => {
    await page.getByRole('button', { name: 'Lock attendance' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Lock attendance' }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Approve payroll' }).click()
    await page.getByRole('dialog').waitFor()
  },
  entry: async (page) => {
    await page.getByRole('button', { name: 'Add an entry' }).click()
    await page.getByRole('dialog').waitFor()
  },
  range90: async (page) => {
    await page.getByRole('radio', { name: 'Last 90 days' }).or(page.getByRole('button', { name: 'Last 90 days' })).first().click()
  },
  range7: async (page) => {
    await page.getByRole('radio', { name: 'Last 7 days' }).or(page.getByRole('button', { name: 'Last 7 days' })).first().click()
  },
  countyAdd: async (page) => {
    await page.getByRole('button', { name: 'Actions for Counties' }).click()
    await page.getByRole('menuitem', { name: 'Add county' }).click()
    await page.getByRole('dialog').waitFor()
  },
  countyEdit: async (page) => {
    await page.locator('[data-row-id]').first().click()
    await page.getByRole('button', { name: 'Edit county' }).click()
    await page.getByRole('dialog', { name: /County,/ }).last().waitFor()
  },
  countyFacet: async (page) => {
    await page.getByRole('combobox', { name: 'State' }).click()
    await page.getByRole('listbox').waitFor()
  },
  fixLink: async (page) => {
    await page.locator('[data-row-id]').first().click()
    await page.getByRole('button', { name: /^Replace the link/ }).first().click()
    await page.getByRole('dialog', { name: / link — / }).waitFor()
  },
  addStaff: async (page) => {
    await page.getByRole('button', { name: /Add a person/ }).first().click()
    await page.getByRole('dialog').waitFor()
  },
  editRole: async (page) => {
    await page.getByRole('button', { name: /New role/ }).first().click()
    await page.getByRole('dialog').waitFor()
  },
  addClient: async (page) => {
    await page.getByRole('button', { name: 'Actions for Clients' }).click()
    await page.getByRole('menuitem', { name: 'Add a client directly' }).click()
    await page.getByRole('dialog').waitFor()
  },
  addDept: async (page) => {
    await page.getByRole('button', { name: /Add department/ }).first().click()
    await page.getByRole('dialog').waitFor()
  },
  closeWorkspace: async (page) => {
    await page.getByRole('button', { name: 'Close', exact: true }).first().click()
    await page.getByRole('dialog').waitFor()
  },
  naming: async (page) => {
    await page.getByRole('tab', { name: 'Naming' }).click()
  },
  dryrun: async (page) => {
    await page.getByRole('button', { name: 'Dry run against today' }).click()
    await page.getByRole('dialog').waitFor()
  },
}

const gallery = [
  ['gallery', '/gallery', 1440, false],
  ['gallery-dark', '/gallery', 1440, true],
  ['gallery-phone', '/gallery', 420, false],
  ['gallery-phone-dark', '/gallery', 420, true],
]

const all = process.env.SHOTS_GALLERY ? gallery : [
  ['dash', '/dash', 1440, false],
  ['dash-dark', '/dash', 1440, true],
  ['orders', '/orders', 1440, false],
  ['orders-facets', '/orders?cl=MGR&co=Cambria%2C+PA&dw=late', 1440, false],
  ['orders-peek', '/orders?peek=4192254-2', 1440, false],
  ['orders-phone', '/orders?pill=late', 420, false],
  ['orders-facets-phone', '/orders?cl=MGR&dw=late', 420, false],
  ['order', '/orders/4192254-2', 1440, false],
  ['order-assignment', '/orders/4192254-2?tab=Assignment', 1440, false],
  ['order-quality', '/orders/4192254-2?tab=Quality', 1440, false],
  ['order-documents', '/orders/4192254-2?tab=Documents', 1440, false],
  ['order-history', '/orders/4192254-2?tab=History', 1440, false],
  ['order-notes', '/orders/4192254-2?tab=Notes', 1440, false],
  ['order-costs', '/orders/4192254-2?tab=Costs', 1440, false],
  ['order-links', '/orders/4192254-2?tab=County+links', 1440, false],
  ['order-dark', '/orders/4192254-2', 1440, true],
  ['order-phone', '/orders/4192254-2', 420, false],
  ['order-new', '/orders/new', 1440, false],
  ['order-new-mail', '/orders/new?mail=CSSWV-635007', 1440, false],
  ['order-new-phone', '/orders/new', 420, false],
  ['intake', '/orders/inbox', 1440, false],
  ['intake-phone', '/orders/inbox', 420, false],
  ['commitment', '/commitment', 1440, false],
  ['commitment-preview', '/commitment?tab=Preview', 1440, false],
  ['commitment-documents', '/commitment?tab=Documents', 1440, false],
  ['assignment', '/assign', 1440, false],
  ['assign-exceptions', '/team?tab=place', 1440, false],
  ['assign-capacity', '/team?tab=load', 1440, false],
  ['assign-rules', '/settings/assignment?tab=Rules', 1440, false],
  ['assign-levels', '/settings/assignment?tab=Levels', 1440, false],
  ['assign-trace', '/settings/assignment?tab=Placed%20today', 1440, false, EMAIL, 'trace'],
  ['assign-picker', '/team?tab=place', 1440, false, EMAIL, 'picker'],
  ['assign-override', '/team?tab=place', 1440, false, EMAIL, 'override'],
  ['assign-rule-editor', '/settings/assignment?tab=Rules', 1440, false, EMAIL, 'rule'],
  ['assign-dry-run', '/settings/assignment?tab=Rules', 1440, false, EMAIL, 'dryrun'],
  ['assign-dark', '/assign', 1440, true],
  ['assign-exceptions-dark', '/team?tab=place', 1440, true],
  ['assign-capacity-dark', '/team?tab=load', 1440, true],
  ['assign-override-dark', '/team?tab=place', 1440, true, EMAIL, 'override'],
  ['assign-phone', '/assign', 420, false],
  ['assign-exceptions-phone', '/team?tab=place', 420, false],
  ['assign-capacity-phone', '/team?tab=load', 420, false],
  ['assign-rules-phone', '/settings/assignment?tab=Rules', 420, false],
  ['assign-levels-phone', '/settings/assignment?tab=Levels', 420, false],
  ['assign-picker-phone', '/team?tab=place', 420, false, EMAIL, 'picker'],
  ['assign-lead', '/assign', 1440, false, LEAD],
  ['assign-lead-exceptions', '/team?tab=place', 1440, false, LEAD],
  ['assign-lead-capacity', '/team?tab=load', 1440, false, LEAD],
  ['assign-lead-rules', '/settings/assignment?tab=Rules', 1440, false, LEAD],
  ['assign-lead-levels', '/settings/assignment?tab=Levels', 1440, false, LEAD],
  ['assign-lead-override', '/team?tab=place', 1440, false, LEAD, 'override'],
  ['counties', '/counties', 1440, false],
  ['counties-broken', '/counties?f=bad', 1440, false],
  ['counties-facet', '/counties', 1440, false, EMAIL, 'countyFacet'],
  ['county-add', '/counties', 1440, false, EMAIL, 'countyAdd'],
  ['county-edit', '/counties', 1440, false, EMAIL, 'countyEdit'],
  ['county-edit-dark', '/counties', 1440, true, EMAIL, 'countyEdit'],
  ['county-fix', '/counties?f=bad', 1440, false, EMAIL, 'fixLink'],
  ['counties-dark', '/counties', 1440, true],
  ['counties-phone', '/counties', 420, false],
  ['county-edit-phone', '/counties', 420, false, EMAIL, 'countyEdit'],
  ['linkcheck', '/linkcheck', 1440, false],
  ['linkcheck-dark', '/linkcheck', 1440, true],
  ['linkcheck-phone', '/linkcheck', 420, false],
  ['reports', '/reports', 1440, false],
  ['reports-assigned', '/reports?tab=Day&sub=Given+out', 1440, false],
  ['reports-turnaround', '/reports?tab=Turnaround', 1440, false],
  ['reports-turnaround-7', '/reports?tab=Turnaround', 1440, false, EMAIL, 'range7'],
  ['reports-staff', '/reports?tab=Work', 1440, false],
  ['reports-department', '/reports?tab=Work&sub=By+department', 1440, false],
  ['reports-quality', '/reports?tab=Quality', 1440, false],
  ['reports-quality-7', '/reports?tab=Quality', 1440, false, EMAIL, 'range7'],
  ['reports-money', '/reports?tab=Money', 1440, false],
  ['reports-turnaround-dark', '/reports?tab=Turnaround', 1440, true],
  ['reports-quality-dark', '/reports?tab=Quality', 1440, true],
  ['reports-phone', '/reports', 420, false],
  ['reports-turnaround-phone', '/reports?tab=Turnaround', 420, false],
  ['reports-turnaround-90-phone', '/reports?tab=Turnaround', 420, false, EMAIL, 'range90'],
  ['company-company', '/settings/company', 1440, false],
  ['company-staff', '/people', 1440, false],
  ['company-clients', '/settings/products', 1440, false],
  ['company-departments', '/settings/departments', 1440, false],
  ['company-roles', '/settings/roles', 1440, false],
  ['company-workflow', '/settings/workflow', 1440, false],
  ['company-turnaround', '/settings/turnaround', 1440, false],
  ['company-payroll', '/settings/pay', 1440, false],
  ['company-sla-budgets', '/settings/turnaround?sub=Stage+budgets', 1440, false],
  ['company-sla-clock', '/settings/turnaround?sub=How+the+clock+runs', 1440, false],
  ['company-workflow-naming', '/settings/workflow', 1440, false, EMAIL, 'naming'],
  ['company-roles-phone', '/settings/roles', 420, false],
  ['company-roles-dark', '/settings/roles', 1440, true],
  ['company-role-form', '/settings/roles', 1440, false, EMAIL, 'editRole'],
  ['company-role-form-dark', '/settings/roles', 1440, true, EMAIL, 'editRole'],
  ['company-staff-form', '/people', 1440, false, EMAIL, 'addStaff'],
  ['company-staff-form-phone', '/people', 420, false, EMAIL, 'addStaff'],
  ['company-client-form', '/clients', 1440, false, EMAIL, 'addClient'],
  ['company-dept-form', '/settings/departments', 1440, false, EMAIL, 'addDept'],
  ['company-close', '/settings/company', 1440, false, EMAIL, 'closeWorkspace'],
  ['company-staff-phone', '/people', 420, false],
  ['company-dark', '/settings/company', 1440, true],
  ['person-work', '/staff/pd?tab=Work', 1440, false],
  ['person-quality', '/staff/pd?tab=Quality', 1440, false],
  ['person-access', '/staff/pd?tab=Access', 1440, false],
  ['person-phone', '/staff/pd', 420, false],
  ['integrations', '/settings/integrations', 1440, false],
  ['integrations-dark', '/settings/integrations', 1440, true],
  ['integrations-phone', '/settings/integrations', 420, false],
  ['onboard', '/settings/setup', 1440, false],
  ['onboard-dark', '/settings/setup', 1440, true],
  ['platform', '/platform', 1440, false],
  ['platform-dark', '/platform', 1440, true],
  ['person', '/staff/pd', 1440, false],
  ['person-dark', '/staff/pd', 1440, true],
  ['client', '/clients/MGR', 1440, false],
  ['client-turnaround', '/clients/MGR?tab=Turnaround', 1440, false],
  ['client-invoices', '/clients/MGR?tab=Invoices', 1440, false],
  ['client-prefixes', '/clients/MGR?tab=Order+prefixes', 1440, false],
  ['client-dark', '/clients/MGR', 1440, true],
  ['client-phone', '/clients/MGR', 420, false],
  ['leads', '/leads', 1440, false],
  ['leads-board', '/leads?view=board', 1440, false],
  ['leads-dark', '/leads', 1440, true],
  ['leads-phone', '/leads', 420, false],
  ['leads-board-phone', '/leads?view=board', 420, false],
  ['billing', '/billing', 1440, false],
  ['billing-matrix', '/billing?view=invoices&tab=Client+%C3%97+month', 1440, false],
  ['billing-unbilled', '/billing?view=unbilled', 1440, false],
  ['billing-owed', '/billing?view=owed', 1440, false],
  ['billing-draft', '/billing/draft?client=CSS&m=Aug+2026', 1440, false],
  ['billing-draft-phone', '/billing/draft?client=CSS&m=Aug+2026', 420, false],
  ['billing-invoice-page', '/billing/INV-2026-0405', 1440, false],
  ['billing-dark', '/billing', 1440, true],
  ['billing-phone', '/billing', 420, false],
  ['billing-invoice', '/billing', 1440, false, EMAIL, 'invoice'],
  ['billing-payment', '/billing?view=invoices', 1440, false, EMAIL, 'payment'],
  ['attend', '/attend', 1440, false],
  ['attend-roster', '/attend?tab=Roster', 1440, false],
  ['attend-month', '/attend?tab=This+month', 1440, false],
  ['attend-late', '/attend?tab=Late+logins', 1440, false],
  ['attend-patterns', '/attend?tab=Patterns', 1440, false],
  ['attend-how', '/attend?tab=How+it+works', 1440, false],
  ['attend-dark', '/attend', 1440, true],
  ['attend-late-dark', '/attend?tab=Late+logins', 1440, true],
  ['attend-phone', '/attend', 420, false],
  ['attend-roster-phone', '/attend?tab=Roster', 420, false],
  ['leave', '/me/time?part=leave', 1440, false],
  ['leave-all', '/leave?pill=all', 1440, false],
  ['leave-policy', '/leave?tab=Policy', 1440, false],
  ['leave-form', '/me/time?part=leave', 1440, false, EMAIL, 'leave'],
  ['leave-dark', '/me/time?part=leave', 1440, true],
  ['leave-form-dark', '/me/time?part=leave', 1440, true, EMAIL, 'leave'],
  ['leave-phone', '/me/time?part=leave', 420, false],
  ['leave-calendar', '/me/time?part=calendar', 1440, false],
  ['leave-calendar-dark', '/me/time?part=calendar', 1440, true],
  ['leave-calendar-phone', '/me/time?part=calendar', 420, false],
  ['leave-staff', '/me/time', 1440, false, STAFF],
  ['leave-staff-form', '/me/time?apply=leave', 1440, false, STAFF],
  ['leave-staff-phone', '/me/time', 420, false, STAFF],
  ['hiring', '/hiring', 1440, false],
  ['hiring-role', '/hiring?job=J1', 1440, false],
  ['hiring-opening', '/hiring', 1440, false, EMAIL, 'opening'],
  ['hiring-dark', '/hiring', 1440, true],
  ['hiring-phone', '/hiring', 420, false],
  ['hiring-560', '/hiring', 560, false],
  ['hiring-561', '/hiring', 561, false],
  ['payroll', '/payroll', 1440, false],
  ['payroll-approve', '/payroll', 1440, false, EMAIL, 'approve'],
  ['payroll-approve-dark', '/payroll', 1440, true, EMAIL, 'approve'],
  ['payroll-register', '/payroll?tab=Register', 1440, false],
  ['payroll-cost', '/payroll?tab=Cost+and+statutory', 1440, false],
  ['payroll-leavers', '/payroll?tab=Leavers', 1440, false],
  ['payroll-june', '/payroll?m=Jun+2026', 1440, false],
  ['payroll-dark', '/payroll', 1440, true],
  ['payroll-phone', '/payroll', 420, false],
  ['payroll-register-phone', '/payroll?tab=Register', 420, false],
  ['payslips', '/payslips', 1440, false],
  ['payslips-one', '/payslips?tab=One+person', 1440, false],
  ['payslips-dark', '/payslips', 1440, true],
  ['payslips-phone', '/payslips', 420, false],
  ['payslip-doc', '/payslips/pd?m=Jul+2026', 1440, false],
  ['payslip-doc-dark', '/payslips/pd?m=Jul+2026', 1440, true],
  ['payslip-doc-phone', '/payslips/pd?m=Jul+2026', 420, false],
  ['mypay', '/me/pay', 1440, false, STAFF],
  ['mypay-dark', '/me/pay', 1440, true, STAFF],
  ['mypay-phone', '/me/pay', 420, false, STAFF],
  ['mypay-doc', '/payslips/us?m=Jun+2026', 1440, false, STAFF],
  ['petty', '/petty', 1440, false],
  ['petty-entry', '/petty', 1440, false, EMAIL, 'entry'],
  ['petty-dark', '/petty', 1440, true],
  ['petty-phone', '/petty', 420, false],
  ['loans', '/me/pay?part=loans', 1440, false],
  ['loans-requested', '/loans?pill=requested', 1440, false],
  ['loans-dark', '/me/pay?part=loans', 1440, true],
  ['loans-phone', '/me/pay?part=loans', 420, false],
  ['loan', '/loans/L1', 1440, false],
  ['loan-schedule', '/loans/L1?tab=Schedule', 1440, false],
  ['loan-activity', '/loans/L1?tab=Activity', 1440, false],
  ['loan-phone', '/loans/L1', 420, false],
  ['loan-new', '/loans/new', 1440, false],
  ['loans-staff', '/me/pay?part=loans', 1440, false, STAFF],
  ['lead', '/leads/l1', 1440, false],
  ['lead-dark', '/leads/l1', 1440, true],
  ['lead-new', '/clients?add=prospect', 1440, false],
  ['dash-phone', '/dash', 420, false],
  ['lead-phone', '/leads/l1', 420, false],
  ['mywork', '/mywork', 1440, false, STAFF],
  ['mywork-dark', '/mywork', 1440, true, STAFF],
  ['mywork-phone', '/mywork', 420, false, STAFF],
  ['myperf', '/mywork?part=doing', 1440, false, STAFF],
  ['myperf-phone', '/mywork?part=doing', 420, false, STAFF],
  ['order-staff', '/orders/4192033-2', 1440, false, STAFF],
  ['order-staff-assignment', '/orders/4192033-2?tab=Assignment', 1440, false, STAFF],
  ['order-staff-quality', '/orders/4192033-2?tab=Quality', 1440, false, STAFF],
  ['order-staff-documents', '/orders/4192033-2?tab=Documents', 1440, false, STAFF],
  ['order-staff-history', '/orders/4192033-2?tab=History', 1440, false, STAFF],
  ['order-staff-notes', '/orders/4192033-2?tab=Notes', 1440, false, STAFF],
  ['order-staff-links', '/orders/4192033-2?tab=County+links', 1440, false, STAFF],
  ['orders-staff-peek', '/orders?peek=4192033-2', 1440, false, STAFF],
  ['orders-staff', '/orders', 1440, false, STAFF],
]

const slug = (route) => route.replace(/^\//, '').replace(/[^\w]+/g, '-').replace(/-+$/, '') || 'root'
const matrix = [...new Map(all.filter((s) => !s[5]).map((s) => [`${s[1]} ${s[4] ?? EMAIL}`, s])).values()].flatMap(([, route, , , email]) =>
  [1440, 420].flatMap((width) =>
    [false, true].map((dark) => [`${slug(route)}${email && email !== EMAIL ? `-${email.split('.')[0]}` : ''}-${width}${dark ? '-dark' : ''}`, route, width, dark, email]),
  ),
)
const only = process.env.SHOTS_ONLY ? new RegExp(process.env.SHOTS_ONLY) : null
const listed = process.env.SHOTS_MATRIX ? matrix : all
const shots = only ? listed.filter((s) => only.test(s[0])) : listed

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

  for (const [name, route, width, dark, , act] of shots.filter((s) => (s[4] ?? EMAIL) === email)) {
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
    if (act) {
      await acts[act](page)
      await page.waitForTimeout(1000)
    }
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: !act })
    console.log(`  ${name.padEnd(14)} ${route}`)
  }
  await browser.close()
}

console.log(`\n${shots.length} screenshots in ${OUT}/`)
