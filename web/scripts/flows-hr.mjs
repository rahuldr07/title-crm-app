import { chromium } from 'playwright'
import { setTimeout as sleep } from 'node:timers/promises'
import { original } from './layout.mjs'

const BASE = process.env.PREVIEW_URL ?? 'http://localhost:4173'
const WIDTH = Number(process.env.FLOWS_WIDTH ?? 1440)
const failures = []
const report = (ok, what) => {
  console.log((ok ? '  ok    ' : '  FAIL  ') + what)
  if (!ok) failures.push(what)
}
const expect = async (what, test, timeout = 5_000) => {
  const until = Date.now() + timeout
  let ok = await test().catch(() => false)
  while (!ok && Date.now() < until) {
    await sleep(100)
    ok = await test().catch(() => false)
  }
  report(!!ok, what)
}

const browser = await chromium.launch({
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
})

const enter = async (page, email) => {
  await page.getByRole('textbox', { name: 'Work Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill('titlecrm-dev')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })
}
const start = async (email) => {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: WIDTH > 500 ? 900 : 844 } })
  await context.addInitScript(original)
  await context.route((u) => u.pathname.startsWith('/api/'), (r) => r.abort())
  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push(`${email} threw: ${e.message}`))
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded' })
  await enter(page, email)
  return page
}
const switchTo = async (page, email) => {
  await sleep(400)
  await page.getByRole('button', { name: /^Account menu for/ }).click()
  await page.getByRole('menuitem', { name: /Sign out/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.waitForURL(/signin/)
  await enter(page, email)
}
const go = async (page, path) => {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.getByRole('main').waitFor()
  await sleep(300)
}
const main = (page) => page.getByRole('main')
const says = (page, pattern) => async () => pattern.test(await main(page).innerText())
const pick = async (page, scope, label, option) => {
  await scope.getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option }).first().click()
}
const typeDate = async (scope, label, value) => {
  const box = scope.getByRole('textbox', { name: label })
  await box.fill(value)
  await box.press('Tab')
}
const approve = async (page, name) => {
  await sleep(700)
  await main(page).getByRole('article', { name }).first().getByRole('button', { name: 'Approve' }).click()
}
const closed = (page) => async () => (await page.getByRole('dialog').count()) === 0

const hiring = async () => {
  console.log('hiring')
  const page = await start('harry.whitfield@keystoneabstract.com')
  const m = main(page)
  await go(page, '/hiring')
  const seats = async () => Number((await m.innerText()).match(/(\d+) seats? to fill/)?.[1])
  const before = await seats()
  await m.getByRole('button', { name: /Add a candidate$/ }).click()
  const form = page.getByRole('dialog')
  await form.getByRole('textbox', { name: 'Name' }).fill('Meena Rao')
  await pick(page, form, 'Applied for', /Search QC reviewer/)
  await form.getByRole('button', { name: 'Add to Applied' }).click()
  await expect('a candidate who applied lands on the board', says(page, /Meena Rao/))
  for (const to of ['Screened', 'Interview', 'Offer', 'Verification']) {
    await sleep(400)
    await m.getByRole('button', { name: /Open Meena Rao/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: `Move to ${to}` }).click()
    await page.keyboard.press('Escape')
  }
  await sleep(400)
  await m.getByRole('button', { name: /Open Meena Rao/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Mark joined' }).click()
  const staff = page.getByRole('dialog')
  await staff.getByRole('textbox', { name: 'Email' }).fill('meena.rao@keystoneabstract.com')
  await staff.getByRole('button', { name: 'Next: pay and papers' }).click()
  await staff.getByRole('button', { name: 'Add a person' }).click()
  await expect('joining opens the new person', async () => /^\/people\/[^/]+$/.test(new URL(page.url()).pathname))
  await expect('the new person’s page is drawn', async () => (await page.getByRole('main').getByRole('heading', { level: 1, name: /Meena Rao/ }).count()) === 1 && (await page.getByRole('dialog').count()) === 0)
  await go(page, '/hiring')
  await expect('joining takes a seat off the opening', async () => (await seats()) === before - 1)
  await sleep(400)
  await m.getByRole('button', { name: /Open Deepa Shetty/ }).click()
  await expect('a join past the last seat is refused before the form', () =>
    page.getByRole('dialog').getByRole('button', { name: 'Mark joined' }).isDisabled(),
  )
  await page.keyboard.press('Escape')
  await sleep(400)
  await m.getByRole('tab', { name: /Joined and exited/ }).click()
  await m.getByRole('row', { name: 'Open Meena Rao', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Open staff record' }).click()
  await expect('the new joiner’s record has the joining checklist', says(page, /3 of 9 details are in/))
  await switchTo(page, 'meena.rao@keystoneabstract.com')
  await expect('the new joiner signs in to their own My work', async () => new URL(page.url()).pathname === '/mywork' && (await says(page, /My work/)()))
  await page.context().close()
}

const leave = async () => {
  console.log('leave')
  const page = await start('uma.sankar@keystoneabstract.com')
  const m = main(page)
  await go(page, '/me/time')
  await m.getByRole('button', { name: /New request$/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Leave/ }).click()
  const form = page.getByRole('dialog', { name: 'When are you off?' })
  await form.getByRole('radio', { name: /^Casual leave/ }).check()
  await pick(page, form, 'How long', /^2 days/)
  await typeDate(form, 'Starting', '08/03/2026')
  await form.getByRole('textbox', { name: 'Reason' }).fill('Family function')
  await form.getByRole('button', { name: /^Send/ }).click()
  await expect('the request is sent', closed(page))
  await switchTo(page, 'ashok.s@keystoneabstract.com')
  await go(page, '/approvals')
  await approve(page, /^Uma Sankar, Casual leave/)
  await go(page, '/me/time?part=calendar')
  await expect('the calendar has her off today', says(page, /people are on leave[^]*Uma Sankar/))
  await go(page, '/team?tab=load')
  await expect('today’s load counts her as on leave', says(page, /Not in:[^\n]*Uma Sankar \(on leave\)/))
  await switchTo(page, 'uma.sankar@keystoneabstract.com')
  await expect('her queue was given to others', says(page, /Your queue is clear/))
  await go(page, '/me/time')
  await expect('leave already started is listed as approved and offers no Withdraw', async () =>
    (await says(page, /Casual leave\s*Approved\s*08\/03\/2026 → 08\/04\/2026/)()) && (await m.getByRole('button', { name: /^Withdraw Casual leave, 08\/03\/2026/ }).count()) === 0,
  )
  await page.context().close()
}

const attendance = async () => {
  console.log('attendance')
  const page = await start('uma.sankar@keystoneabstract.com')
  const m = main(page)
  await go(page, '/me/time')
  await m.getByRole('button', { name: /New request$/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Attendance correction/ }).click()
  const form = page.getByRole('dialog', { name: 'Which punch is wrong?' })
  await typeDate(form, 'Which day', '07/31/2026')
  await form.getByRole('textbox', { name: 'What really happened' }).fill('At the sub-registrar office from 15:30')
  await form.getByRole('button', { name: /^Send/ }).click()
  await expect('the correction waits on her lead', says(page, /Attendance correction\s*Waiting for [^\n]+\s*07\/31\/2026 · Checked in at 16:40 IST → At the sub-registrar office from 15:30/))
  await switchTo(page, 'ashok.s@keystoneabstract.com')
  await go(page, '/time')
  await expect('Team time decides nothing: the correction is a count that opens Approvals', async () => (await m.getByRole('button', { name: 'Approve' }).count()) === 0 && (await m.getByText(/time requests? in Approvals/).count()) > 0)
  await m.getByRole('button', { name: 'Open Approvals' }).click()
  await approve(page, /^Uma Sankar, Attendance correction/)
  await go(page, '/time?tab=Late%20logins')
  await expect('an old Late logins link opens Late arrivals', async () => (await m.getByRole('tab', { name: /Late arrivals/, selected: true }).count()) === 1)
  const waived = m.getByRole('button', { name: /^Waived/ }).filter({ visible: true })
  const every = m.getByRole('radio', { name: /^Every late punch/ })
  await waived.or(every).first().waitFor()
  if (!(await waived.isVisible())) await every.click()
  await waived.click()
  await expect('the late mark of that day is waived with her account', says(page, /Corrected: At the sub-registrar office/))
  await page.context().close()
}

const payroll = async () => {
  console.log('claims and payroll')
  const page = await start('devendra.n@keystoneabstract.com')
  const m = main(page)
  await go(page, '/me/pay')
  await expect('the page is My pay', async () => (await m.getByRole('heading', { level: 1, name: 'My pay' }).count()) === 1)
  await m.getByRole('button', { name: 'File a claim' }).click()
  const form = page.getByRole('dialog')
  await form.getByRole('textbox', { name: 'What it was for' }).fill('Courier to client')
  await form.getByRole('textbox', { name: 'Amount' }).fill('420')
  await form.getByRole('button', { name: 'Send to Harry Whitfield' }).click()
  await expect('the claim is waiting', says(page, /Courier to client[^]*?Waiting[^]*?₹420 · Jul 2026 payslip/))
  await switchTo(page, 'harry.whitfield@keystoneabstract.com')
  await go(page, '/approvals?kind=claim')
  await approve(page, /^Devendra N, /)
  const reason = page.getByRole('dialog')
  if (await reason.count()) await reason.getByRole('button', { name: /^Approve/ }).click()
  await go(page, '/payroll')
  for (const step of ['Lock attendance', 'Finish the review', 'Approve payroll', 'Publish payslips']) {
    await page.waitForTimeout(800)
    if (step === 'Finish the review') await expect('the approved claim is in the review', says(page, /Claims approved in Jul 2026[^]*?Devendra N ₹420/))
    await m.getByRole('button', { name: step }).first().click()
    if (step === 'Finish the review') continue
    const dialog = page.getByRole('dialog')
    const name = dialog.getByRole('textbox')
    if (await name.count()) await name.first().fill('Harry Whitfield')
    await dialog.getByRole('button', { name: /^(Lock attendance|Approve Jul|Publish Jul)/ }).click()
    await expect(`${step} closes its dialog`, closed(page))
  }
  await expect('July is published', says(page, /Jul 2026 · Published/))
  await switchTo(page, 'devendra.n@keystoneabstract.com')
  await go(page, '/payslips/dn?m=Jul 2026')
  await expect('his July payslip pays the claim back', says(page, /Courier to client\s*\+?₹420/))
  await go(page, '/payslips/us?m=Jul 2026')
  await expect('a colleague’s payslip stays closed to him', says(page, /Not yours to open/))
  await page.context().close()
}

const loans = async () => {
  console.log('loans')
  const page = await start('kavitha.v@keystoneabstract.com')
  const m = main(page)
  await go(page, '/me/pay')
  await m.getByRole('button', { name: 'Actions for My pay' }).click()
  await page.getByRole('menuitem', { name: 'Ask for a loan' }).click()
  const form = page.getByRole('dialog')
  await pick(page, form, 'Type', /Staff loan/)
  await form.getByRole('textbox', { name: 'Amount' }).fill('30000')
  await form.getByRole('textbox', { name: /Monthly instalment/ }).fill('5000')
  await form.getByRole('textbox', { name: /for/ }).fill('Two-wheeler repair')
  await form.getByRole('button', { name: 'Send to Harry Whitfield' }).click()
  await expect('the loan is requested', says(page, /Staff loan\s*Waiting for a decision/))
  await switchTo(page, 'harry.whitfield@keystoneabstract.com')
  await go(page, '/approvals')
  await expect('the loan card names the first payslip it comes off', says(page, /Kavitha V[^]*?Staff loan[^]*?from the Sep 2026 payslip/))
  await approve(page, /^Kavitha V, Staff loan/)
  await go(page, '/loans')
  await expect('the next instalment is September', says(page, /Kavitha V[^]*?Staff loan[^]*?₹30,000[^]*?Sep 2026/))
  await page.context().close()
}

const petty = async () => {
  console.log('petty cash')
  const page = await start('harry.whitfield@keystoneabstract.com')
  await go(page, '/petty')
  await main(page).getByRole('button', { name: 'Count cash' }).first().click()
  await page.getByRole('dialog').getByRole('spinbutton', { name: 'Counted' }).fill('25650')
  await page.getByRole('dialog').getByRole('button', { name: 'Record the count' }).click()
  await expect('someone other than the custodian counts the box', says(page, /Last counted[^]*?by Harry Whitfield/))
  await page.context().close()
}

const only = process.env.FLOWS_ONLY?.split(',')
for (const flow of [hiring, leave, attendance, payroll, loans, petty].filter((f) => !only || only.includes(f.name))) {
  try {
    await flow()
  } catch (e) {
    report(false, `${flow.name} stopped: ${e.message.split('\n').slice(0, 3).join(' ')}`)
  }
}
await browser.close()
if (failures.length) {
  console.log(`\n${failures.length} failed`)
  process.exit(1)
}
console.log('\nevery HR flow passed')
