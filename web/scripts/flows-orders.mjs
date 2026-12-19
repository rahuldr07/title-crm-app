import { chromium } from 'playwright'
import { setTimeout as sleep } from 'node:timers/promises'

const BASE = process.env.PREVIEW_URL ?? 'http://localhost:4173'
const SHOTS = process.env.FLOW_SHOTS
const ADMIN = 'harry.whitfield@keystoneabstract.com'
const who = (n) => `${n}@keystoneabstract.com`

const failures = []
const report = (ok, what) => {
  console.log((ok ? '  ok    ' : '  FAIL  ') + what)
  if (!ok) failures.push(what)
}
const expect = async (what, test, timeout = 5_000) => {
  const until = Date.now() + timeout
  let ok = await test().catch(() => false)
  while (!ok && Date.now() < until) {
    await sleep(150)
    ok = await test().catch(() => false)
  }
  report(!!ok, what)
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })

const session = async (width) => {
  const context = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 } })
  await context.route((u) => u.pathname.startsWith('/api/'), (r) => r.abort())
  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push(`page threw: ${e.message}`))
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 20_000 })
  return page
}
const main = (page) => page.getByRole('main')
const text = async (page) => await main(page).innerText()
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }) : null)
const signIn = async (page, email) => {
  await page.getByRole('textbox', { name: 'Work Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill('demo')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })
  await main(page).getByRole('heading').first().waitFor({ timeout: 10_000 })
  await sleep(400)
}
const signOut = async (page) => {
  await page.getByRole('button', { name: /^Account menu for/ }).click()
  await page.getByRole('menuitem', { name: /sign out/i }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.waitForURL((u) => u.pathname.startsWith('/signin'))
  const confirm = main(page).getByRole('button', { name: 'Sign out' })
  const email = page.getByRole('textbox', { name: 'Work Email' })
  await confirm.or(email).first().waitFor({ timeout: 10_000 })
  if (await confirm.isVisible()) await confirm.click()
  await page.getByRole('textbox', { name: 'Work Email' }).waitFor({ timeout: 10_000 }).catch(async (e) => {
    await shot(page, 'signout-stuck')
    console.log(page.url(), (await page.locator('body').ariaSnapshot()).slice(0, 1500))
    throw e
  })
}
const as = async (page, email) => {
  await signOut(page)
  await signIn(page, email)
}
const go = async (page, path) => {
  await page.mouse.move(0, 0)
  await page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }))
  }, path)
  await main(page).getByRole('heading').first().waitFor({ timeout: 10_000 })
  await sleep(500)
}
const toasts = (page) => page.locator('[data-sonner-toaster]').innerText().catch(() => '')
const dialog = (page) => page.getByRole('dialog')
const pick = async (page, label, option) => {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option }).first().click()
  await sleep(200)
}
const kpi = async (page, title) => {
  const t = await text(page)
  const m = t.match(title === 'Received' ? /([\d,]+) received today/ : new RegExp(`${title}\\n([\\d,]+)`))
  return m ? Number(m[1].replace(/,/g, '')) : NaN
}
const exceptions = async (page) => {
  await go(page, '/team?tab=place')
  await main(page).getByRole('tab', { name: /^Unassigned/ }).waitFor()
  const t = await text(page)
  const now = t.match(/(\d+) orders? can start now with nobody on/)
  const later = t.match(/(\d+) more ha(?:s|ve) a later stage nobody is on/)
  return (now ? Number(now[1]) : 0) + (later ? Number(later[1]) : 0)
}
const newOrder = async (page, { county, address, client }) => {
  await go(page, '/orders/new')
  if (client) await pick(page, 'Client', client)
  await main(page).getByRole('textbox', { name: 'Address' }).fill(address)
  await main(page).getByRole('combobox', { name: 'County' }).click()
  await page.keyboard.type(county)
  await page.getByRole('option').first().click()
  await sleep(300)
  await main(page).getByRole('button', { name: 'Create order' }).click()
  await page.waitForURL((u) => /^\/orders\/\d/.test(u.pathname), { timeout: 10_000 })
  return new URL(page.url()).pathname.split('/').pop()
}
const openOrder = (page, id) => go(page, `/orders/${id}`)
const unfold = async (page) => {
  const fold = main(page).getByRole('button', { name: /^Stages/ }).first()
  await fold.or(main(page).locator('#rail')).first().waitFor()
  if ((await fold.count()) && (await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
}
const assignRest = async (page, why) => {
  await unfold(page)
  await main(page).getByRole('button', { name: /(^Assign Search|^Assign Search, nobody yet|, Search\. Choose who does it)$/ }).first().click()
  await pick(page, 'Assign Search', /Uma Sankar/)
  await sleep(300)
  const give = dialog(page).getByRole('button', { name: /^Give it/ })
  if (await give.count()) {
    await dialog(page).getByRole('textbox').fill(why)
    await give.click()
    await sleep(300)
  }
  if (await dialog(page).count()) await page.keyboard.press('Escape')
  await sleep(400)
  await main(page).getByRole('button', { name: 'Assign all' }).first().click()
  await dialog(page).waitFor()
  await sleep(300)
  const reason = dialog(page).getByRole('textbox')
  if (await reason.count()) await reason.fill(why)
  await dialog(page).getByRole('button', { name: /^Assign/ }).last().click()
}
const finish = async (page, id, stage) => {
  await openOrder(page, id)
  await main(page).getByRole('button', { name: /^(Finish & pass on to|Mark sent)/ }).first().click()
  await expect(`${stage} finishes on ${id}`, async () => (await toasts(page)).includes(`${stage} finished`))
}
const rateAndPass = async (page, id, person, stage) => {
  await openOrder(page, id)
  const pass = main(page).getByRole('button', { name: /^Rate & pass to/ }).first()
  const says = (t) => async () => (await pass.isDisabled()) && (await main(page).locator('#work').innerText()).includes(t)
  await expect(`${stage} holds Rate & pass until a score is picked, and says so`, says('Choose a score from 1 to 5 first'))
  await main(page).getByRole('radiogroup', { name: `Score for ${person}` }).getByRole('radio', { name: /^3/ }).click()
  await expect('a defect asks what was wrong first', says('A score this low is a defect'))
  await main(page).getByRole('textbox', { name: 'What was wrong: field and page' }).fill('Vesting deed page missing')
  await pass.click()
  await expect(`${person} is rated and ${stage} passes on ${id}`, async () => (await toasts(page)).includes(`${stage} finished`))
}
const moveTo = async (page, status, why) => {
  await main(page).getByRole('button', { name: 'Move to…' }).click()
  await page.getByRole('menuitem', { name: status === 'Canceled' ? /^Cancel the order/ : new RegExp(`^${status}`) }).click()
  const send = main(page).getByRole('button', { name: status === 'Canceled' ? 'Cancel the order' : `Move to ${status}` })
  await send.click()
  await expect(`${status} asks why first, and focus goes to the reason`, async () => (await main(page).getByRole('alert').allInnerTexts()).some((t) => t.includes('Write the reason first')) && (await page.evaluate(() => document.activeElement?.tagName)) === 'TEXTAREA')
  await main(page).getByRole('textbox', { name: /^Why it/ }).fill(why)
  await send.click()
  await sleep(300)
}
const queueHas = async (page, id) => {
  if ((await text(page)).includes(id)) return true
  await openOrder(page, id)
  return (await main(page).getByRole('button', { name: /^(Finish & pass on to|Mark sent|Rate & pass to)/ }).count()) > 0
}
const holders = async (page, id) => {
  await openOrder(page, id)
  await unfold(page)
  const items = await page.getByRole('list', { name: 'Order progress' }).getByRole('listitem').allInnerTexts()
  return Object.fromEntries(items.map((t) => t.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith(','))).map(([stage, name]) => [stage, name]))
}
const mail = (name) => who(name.toLowerCase().replace(/\s+/g, '.'))
const track = async (page) => {
  await unfold(page)
  return (await page.getByRole('list', { name: 'Order progress' }).innerText()).replace(/\s+/g, ' ')
}

const desk = await session(1440)
await signIn(desk, ADMIN)

console.log('lead to client')
await go(desk, '/leads/l2')
await main(desk).getByRole('button', { name: 'Make a client' }).click()
await dialog(desk).getByRole('textbox', { name: 'Client code' }).fill('MTT')
await dialog(desk).getByRole('button', { name: 'Add client' }).click()
await expect('the won lead becomes a client and says so', async () => (await text(desk)).includes('is a client'))
await go(desk, '/orders/new')
await desk.getByRole('combobox', { name: 'Client', exact: true }).click()
await expect('the new client can take an order', async () => (await desk.getByRole('listbox').innerText()).includes('Maverick Title of Texas'))
await desk.keyboard.press('Escape')

console.log('intake and placement')
await go(desk, '/dash')
const received = await kpi(desk, 'Received')
const delivered = await kpi(desk, 'Sent today')
const before = await exceptions(desk)
const deliveredOf = async () => {
  await go(desk, '/reports?tab=Turnaround')
  const until = Date.now() + 10_000
  let m = (await text(desk)).match(/of ([\d,]+) delivered/i)
  while (!m && Date.now() < until) {
    await sleep(150)
    m = (await text(desk)).match(/of ([\d,]+) delivered/i)
  }
  return m ? Number(m[1].replace(/,/g, '')) : NaN
}
const turnaround = await deliveredOf()
await go(desk, '/orders/inbox')
await main(desk).getByRole('navigation', { name: 'Emails' }).getByRole('button').first().click()
await main(desk).getByRole('button', { name: 'Create order', exact: true }).waitFor()
await sleep(400)
await desk.mouse.move(0, 0)
await desk.locator('.tf-toast').first().waitFor({ state: 'detached' })
await main(desk).getByRole('button', { name: 'Create order', exact: true }).click()
await expect('the inbox creates the order from the clean form', async () => /Order \S+ created/.test(await toasts(desk)))
const fromMail = (await toasts(desk)).match(/Order (\S+) created/)?.[1]
await go(desk, '/orders/inbox')
await expect('the email leaves the inbox once its order is created', async () => !!fromMail && !(await main(desk).getByRole('navigation', { name: 'Emails', includeHidden: true }).textContent()).includes('1204 Oak Lane'))
const id = await newOrder(desk, { county: 'Fulton', address: '12 Oak St, Atlanta' })
await expect('the order is taken with its due date', async () => (await toasts(desk)).includes('Order taken'))
await expect('stages nobody could take wait in Exceptions', async () => (await exceptions(desk)) > before)
await openOrder(desk, id)
await assignRest(desk, 'Due today, everyone else is full')
await expect('Assign all places every stage', async () => (await toasts(desk)).includes('stages assigned'))
await expect('and the exception count falls back', async () => (await exceptions(desk)) <= before + 4)
await go(desk, '/dash')
await expect('Overview counts the two new orders as received', async () => (await kpi(desk, 'Received')) === received + 2)

const on = await holders(desk, id)
console.log('stage owners', JSON.stringify(on))

console.log('each stage worked by its owner')
await as(desk, who('uma.sankar'))
await expect('Search reaches Uma’s queue', () => queueHas(desk, id))
await finish(desk, id, 'Search')
await as(desk, who('jp.ramesh'))
await expect('Search QC reaches JP Ramesh’s queue', () => queueHas(desk, id))
await rateAndPass(desk, id, 'Uma Sankar', 'Search QC')
await expect('the rail shows the score on Search', async () => /Search\s*, done.*Rated 3/.test(await track(desk)))

console.log('hold and resume')
await as(desk, ADMIN)
await openOrder(desk, id)
await moveTo(desk, 'Hold', 'Client asked us to wait')
await expect('Hold keeps the order on Typing', async () => /Typing\s*, waiting Ashok S (?:AS (?:, fixed here )?)?(?:By .*? )?Waiting/.test(await track(desk)))
await expect('and the clock reads paused', async () => (await text(desk)).includes('clock paused'))
await as(desk, who('ashok.s'))
await openOrder(desk, id)
await expect('the holder sees the waiting band and no Finish while it is on Hold', async () => (await text(desk)).includes('Waiting · Hold') && !(await main(desk).getByRole('button', { name: /^Finish/ }).count()))
await as(desk, ADMIN)
await openOrder(desk, id)
await main(desk).getByRole('button', { name: 'Take off waiting' }).click()
await expect('taking it off Hold puts it back on Typing', async () => /Typing\s*, in progress/.test(await track(desk)))

await as(desk, who('ashok.s'))
await finish(desk, id, 'Typing')
await as(desk, who('damodaran.m'))
await expect('Typing QC reaches Damodaran’s queue', () => queueHas(desk, id))
await rateAndPass(desk, id, 'Ashok S', 'Typing QC')

console.log('RTS, the commitment report and Sent')
await as(desk, mail(on.RTS))
await expect(`RTS reaches ${on.RTS}’s queue`, () => queueHas(desk, id))
await go(desk, `/commitment?order=${id}`)
await main(desk).getByRole('textbox', { name: 'Vesting' }).fill('John and Mary Doe, joint tenants')
await main(desk).getByRole('textbox', { name: 'Legal description' }).fill('Lot 4, Block 2, Oak Park, Plat Book 12 p. 40')
await main(desk).getByRole('tab', { name: 'Preview' }).click()
await expect('the preview carries what was captured', async () => (await text(desk)).includes('John and Mary Doe'))
await expect('and can be printed', async () => (await main(desk).getByRole('button', { name: 'Print or save as PDF' }).count()) === 1)
await shot(desk, 'commitment-preview')
await finish(desk, id, 'RTS')
await expect('the order is sent', async () => (await toasts(desk)).includes('Sent to the client'))

console.log('downstream')
await as(desk, ADMIN)
await go(desk, '/dash')
await expect('Overview counts it delivered', async () => (await kpi(desk, 'Sent today')) === delivered + 1)
await expect('and shows what is ready to bill', async () => (await text(desk)).includes('Ready to bill'))
await expect('Reports › Turnaround counts the delivery', async () => (await deliveredOf()) === turnaround + 1)
await as(desk, who('uma.sankar'))
await go(desk, '/mywork?part=doing')
await expect('Uma sees the comment on How I’m doing', async () => (await text(desk)).includes('Vesting deed page missing'))

console.log('Doc Req and cancel')
await as(desk, ADMIN)
const other = await newOrder(desk, { county: 'Fulton', address: '9 Pine St, Atlanta' })
await assignRest(desk, 'Due today')
await sleep(300)
await moveTo(desk, 'Doc Req', 'Need the vesting deed')
await shot(desk, 'docreq-moved')
await as(desk, who('uma.sankar'))
await openOrder(desk, other)
await main(desk).getByRole('button', { name: 'It is in: resume Search' }).click()
await expect('the Search holder takes Doc Req off and it is back on Search', async () => /Search\s*, in progress/.test(await track(desk)))
await as(desk, ADMIN)
await openOrder(desk, other)
await moveTo(desk, 'Canceled', 'Client withdrew the order')
await as(desk, who('uma.sankar'))
await expect('a cancelled order leaves the queue', async () => !(await queueHas(desk, other)))

console.log('phone')
const phone = await session(390)
await signIn(phone, who('uma.sankar'))
await expect('the queue fits a phone', () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
await shot(phone, 'phone-mywork')
await as(phone, ADMIN)
await openOrder(phone, '4192254-2')
await expect('the order page fits a phone', () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
await expect('a phone has the Order form button above the bottom bar', () => phone.getByRole('button', { name: 'Order form', exact: true }).isVisible(), 10_000)
await main(phone).getByRole('button', { name: /^Form p\.(\d+): show where this was read$/ }).first().click()
const sheet = phone.getByRole('dialog', { name: "The client's order form" })
await expect('a source tag opens the form over the page at its page', async () => /was read from the [a-z ]+, page \d+/.test(await sheet.innerText()) && (await sheet.locator('[data-lit]').count()) > 0)
await phone.keyboard.press('Escape')
await expect('Escape closes the form', async () => !(await sheet.isVisible()))
await go(phone, '/orders/inbox')
await expect('the inbox fits a phone', () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))

await browser.close()
if (failures.length) {
  console.error(`\n${failures.length} failed:\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('\nevery order flow passed')
