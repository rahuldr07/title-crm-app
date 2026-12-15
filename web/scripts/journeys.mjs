import { chromium } from 'playwright'
import { setTimeout as sleep } from 'node:timers/promises'

const BASE = process.env.JOURNEYS_URL ?? 'http://localhost:4173'
const PASSWORD = 'titlecrm-dev'
const STAFF = 'uma.sankar@keystoneabstract.com'
const LEAD = 'ashok.s@keystoneabstract.com'
const ADMIN = 'harry.whitfield@keystoneabstract.com'
const QC = 'jp.ramesh@keystoneabstract.com'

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

const failures = []
const report = (passed, what) => {
  console.log((passed ? '  ok    ' : '  FAIL  ') + what)
  if (!passed) failures.push(what)
}
const expect = async (what, test, timeout = 5_000) => {
  const until = Date.now() + timeout
  let passed = await test().catch(() => false)
  while (!passed && Date.now() < until) {
    await sleep(100)
    passed = await test().catch(() => false)
  }
  report(!!passed, what)
}

const browser = await chromium.launch(launchOptions)

const signIn = async (email) => {
  const context = await browser.newContext()
  await context.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort())
  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push(`${email} threw: ${e.message}`))
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await page.getByRole('textbox', { name: 'Work Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })
  console.log(`signed in as ${email}`)
  return page
}

const open = async (page, path) => {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await page.locator('main').waitFor({ timeout: 10_000 })
}
const text = async (page) => (await page.getByRole('main').innerText()).toLowerCase()
const says = (page, pattern) => async () => pattern.test(await text(page))
const tab = async (page, name) => {
  const it = page.getByRole('main').getByRole('tab', { name })
  await it.click()
  await expect(`the ${name} tab opens`, async () => (await it.getAttribute('aria-selected')) === 'true')
}
const noDollar = (page, where) =>
  expect(`${where} shows no $`, async () => !(await page.locator('body').innerText()).includes('$'), 0)

const staff = async () => {
  const page = await signIn(STAFF)
  await expect('staff land on their queue', async () => new URL(page.url()).pathname === '/mywork')
  await page.getByRole('heading', { name: 'Next up' }).waitFor({ timeout: 10_000 })
  await noDollar(page, 'my work')

  await open(page, '/me/profile')
  await page.getByRole('heading', { name: 'How you’re doing' }).waitFor({ timeout: 10_000 })
  await expect('staff see their stages, quality and days on My profile', says(page, /stages finished[\s\S]*quality score[\s\S]*days present/))
  await page.getByRole('main').getByRole('radio', { name: 'Last 6 months' }).click()
  await expect('My profile reads the last six months by month', says(page, /output by month/))
  await expect('My profile lists what is coming up', says(page, /coming up[\s\S]*leave left[\s\S]*latest payslip/))
  await expect('My profile links to their pages', says(page, /about me[\s\S]*your pages[\s\S]*how i’m doing[\s\S]*my time[\s\S]*my pay/))
  await noDollar(page, 'my profile')

  await open(page, '/me/time')
  await page.getByRole('main').getByRole('radio', { name: 'Home' }).click()
  await page.getByRole('main').getByRole('button', { name: 'Check in' }).click()
  await expect('checking in as Home marks the day Home', says(page, /home · change/))
  await page.getByRole('main').getByRole('button', { name: /New request$/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Shift swap/ }).click()
  const swap = page.getByRole('dialog')
  const day = swap.getByRole('textbox', { name: 'Which day' })
  const typed = await day.inputValue()
  await expect('the swap day names its zone', async () => (await swap.innerText()).includes('IST'))
  await swap.getByRole('button', { name: 'Open calendar for Which day' }).press('Enter')
  await expect('the calendar opens on the day in the box', async () =>
    /selected/.test((await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) ?? ''),
  )
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect('a day picked with the keyboard fills the box', async () => (await day.inputValue()) !== typed && (await page.getByRole('grid').count()) === 0)
  await swap.getByRole('combobox', { name: 'Who' }).click()
  await page.getByRole('option').first().click()
  await swap.getByRole('textbox', { name: 'Why' }).fill('Family function')
  await swap.getByRole('button', { name: /^Send/ }).click()
  await expect('the swap is sent', async () => (await page.getByRole('dialog').count()) === 0)

  await open(page, '/mywork')
  await sleep(700)
  await page.getByRole('main').getByRole('button', { name: 'Open the order' }).click()
  await expect('the card opens the order being worked', async () => /^\/orders\/[^/]+$/.test(new URL(page.url()).pathname))
  await page.locator('#work').waitFor({ timeout: 10_000 })
  const tabOn = (name) => page.getByRole('main').getByRole('tab', { name: new RegExp(`^${name}`) }).click()
  await tabOn('Credit Card')
  const charges = page.locator('#charges')
  await charges.getByRole('button', { name: 'Add entry' }).click()
  const cost = page.getByRole('dialog', { name: 'Add a pass-through cost' })
  await cost.getByRole('textbox', { name: 'What for' }).fill('County fee')
  await cost.getByRole('spinbutton', { name: 'Amount' }).fill('12.50')
  await cost.getByRole('button', { name: 'Add', exact: true }).click()
  await expect('the searcher adds a county fee charge to her own order', async () => (await charges.innerText()).includes('County fee') && (await page.getByRole('dialog').count()) === 0)
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null))
  await sleep(600)
  await page.keyboard.press('f')
  await expect(
    'f runs the next step: the stage is passed on, or the panel says why not',
    async () => (await page.getByText(/ finished$/).count()) > 0 || (await page.locator('#work [role="alert"]').count()) > 0,
  )
  for (const [tab, id, name] of [['Details', 'work', 'work panel'], ['Details', 'order', 'details'], ['Details', 'rail', 'assignments'], ['Credit Card', 'charges', 'credit card entries'], ['Notes', 'notes', 'notes'], ['County Links', 'links', 'county links'], ['History', 'activity', 'history']]) {
    await tabOn(tab)
    await expect(`the order's ${tab} tab shows its ${name}`, async () => (await page.locator(`#${id}`).innerText()).trim().length > 0)
  }
  await page.getByRole('main').getByRole('radio', { name: 'Notes' }).click()
  await expect('the activity filter narrows to notes', async () => (await page.getByRole('main').getByRole('radio', { name: 'Notes' }).getAttribute('aria-checked')) === 'true')
  await expect(
    'the order shows no $ outside its charges',
    async () =>
      !(await page.evaluate(() => {
        const hidden = [...document.querySelectorAll('[data-charge], .tf-feed > [data-kind="charge"]')]
        hidden.forEach((el) => el.setAttribute('hidden', ''))
        const text = document.body.innerText
        hidden.forEach((el) => el.removeAttribute('hidden'))
        return text
      })).includes('$'),
    0,
  )
  const order = new URL(page.url()).pathname
  await open(page, `${order}?tab=History`)
  await expect('an old History link opens the History tab', async () => (await page.getByRole('main').getByRole('tab', { name: 'History', exact: true }).getAttribute('aria-selected')) === 'true' && (await page.locator('#activity').count()) === 1)

  await open(page, '/attend')
  await expect('/attend lands a person on My time', async () => new URL(page.url()).pathname === '/me/time')
  await expect('and shows their own time, with a Stats part beside it', async () =>
    (await says(page, /my requests[^]*attendance this month[^]*see attendance/)()) && (await page.getByRole('main').getByRole('tab', { name: 'Stats' }).count()) + (await page.getByRole('main').getByRole('radio', { name: 'Stats' }).count()) > 0,
  )

  await open(page, '/me/time?part=stats')
  await expect('Stats shows their own month: tiles, hours, every day so far and work output', says(page, /days present[^]*days at home[^]*hours[^]*day by day[^]*work output[^]*late marks, last 30 days/))
  await expect('and no refusal', async () => !(await says(page, /you cannot read this month/)()))

  await page.getByRole('button', { name: /^Account menu for/ }).click()
  await page.getByRole('menuitem', { name: 'My profile' }).click()
  await expect('the account menu opens My profile', async () => new URL(page.url()).pathname === '/me/profile')
  await expect('My profile is read-only and shows no pay', async () =>
    (await says(page, /how you’re doing[^]*coming up[^]*about me[^]*your pages/)()) && (await page.getByRole('main').getByRole('textbox').count()) === 0 && !/₹/.test(await text(page)),
  )
  await page.getByRole('button', { name: /^Account menu for/ }).click()
  await expect('the account menu leaves out Notifications while the demo has no choices to make', async () => (await page.getByRole('menuitem', { name: 'My profile' }).count()) === 1 && (await page.getByRole('menuitem', { name: 'Notifications' }).count()) === 0)
  await page.keyboard.press('Escape')
  await page.context().close()
}

const appearance = async () => {
  const page = await signIn(STAFF)
  const html = () => page.evaluate(() => ({ ...document.documentElement.dataset }))
  const set = async (theme, text, density) => {
    const d = await html()
    return d.theme === theme && d.text === text && d.density === density
  }
  await page.getByRole('button', { name: /^Account menu for/ }).click()
  await page.getByRole('menuitem', { name: 'Appearance' }).click()
  await expect('the account menu opens Settings › Appearance', async () => new URL(page.url()).pathname === '/settings/appearance')
  const main = page.getByRole('main')
  const match = main.getByRole('switch', { name: 'Match system' })
  await match.uncheck()
  await main.getByRole('radio', { name: /^Night/ }).check()
  await expect('Night sets the theme', async () => (await html()).theme === 'night')
  await main.getByRole('radio', { name: /^Large/ }).check()
  await main.getByRole('radio', { name: /^Compact/ }).check()
  await expect('Large and Compact set the text and the density', () => set('night', 'large', 'compact'))
  await page.route('**/assets/*.js', (r) => r.abort())
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect('theme.js alone sets all three before the app loads', () => set('night', 'large', 'compact'))
  await page.unroute('**/assets/*.js')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await match.check()
  await main.getByRole('radio', { name: /^Catppuccin Mocha/ }).check()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect('Match system follows a dark device to Mocha with no reload', async () => (await html()).theme === 'mocha')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect('and a light device back to Day', async () => (await html()).theme === 'day')
  await main.getByRole('radio', { name: /^Normal/ }).check()
  await main.getByRole('radio', { name: /^Comfortable/ }).check()
  await expect('Normal and Comfortable clear both attributes', () => set('day', undefined, undefined))
  await page.context().close()
}

const sendBack = async () => {
  const qc = await signIn(QC)
  await open(qc, '/orders/4192033-2')
  await qc.locator('#work').waitFor({ timeout: 10_000 })
  await qc.locator('#work').getByRole('button', { name: /^Send back to / }).click()
  const form = qc.locator('#work')
  await form.locator('textarea').fill('Parcel number is wrong, page 2')
  await form.getByRole('button', { name: /^Send back to / }).last().click()
  await expect('the checker sends the search back with a note', async () => (await text(qc)).includes('search'))
  await qc.getByRole('button', { name: /^Account menu for/ }).click()
  await qc.getByRole('menuitem', { name: 'Sign out' }).click()
  await qc.getByRole('button', { name: 'Sign out', exact: true }).click()
  await qc.waitForURL((u) => u.pathname.startsWith('/signin'), { timeout: 15_000 })
  await qc.getByRole('textbox', { name: 'Work Email' }).fill(STAFF)
  await qc.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
  await qc.getByRole('button', { name: 'Sign in', exact: true }).click()
  await qc.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })
  const staff = qc
  await open(staff, '/orders/4192033-2')
  await expect('the searcher sees the note on her stage card', async () => /Returned by .*Parcel number is wrong, page 2/.test(await staff.locator('#work').innerText()))
  await expect('and it is hers to finish again, back to the same checker', async () => (await staff.locator('#work').innerText()).includes('Finish & pass on to Search QC'))
  await open(staff, '/mywork')
  await expect('and My work lists it as returned, with the checker and the note', async () => {
    const shown = await staff.getByRole('main').innerText()
    return shown.includes('42 Ridge Rd, Wilkes-Barre') && /Returned by .*: Parcel number is wrong, page 2/.test(shown)
  }, 10_000)
  await staff.context().close()
}

const lead = async () => {
  const page = await signIn(LEAD)
  await open(page, '/team?tab=place')
  const exceptions = page.getByRole('main').getByRole('tab', { name: /^Unassigned( \d+)?$/ })
  const count = async () => Number((await exceptions.innerText()).match(/\d+/)?.[0] ?? 0)
  const before = await count()
  report(before > 0, `there are orders to place now (${before})`)

  const stage = page.getByRole('combobox', { name: /^Give .+ to$/ }).first()
  const name = await stage.getAttribute('aria-label')
  await stage.click()
  await page.getByRole('option').and(page.locator(':not([aria-disabled="true"])')).first().click()
  const dialog = page.getByRole('dialog', { name: /is at their target/ })
  if (await dialog.waitFor({ timeout: 1_500 }).then(() => true, () => false)) {
    const give = dialog.getByRole('button', { name: /^Give it to / })
    report(await give.isDisabled(), 'going over target waits for a reason')
    await dialog.getByRole('textbox').fill('Only they have worked this county this week')
    await give.click()
  }
  await expect('placing the stage that can start takes one off the count', async () => (await count()) === before - 1)
  await expect(
    'and that stage leaves the queue',
    async () => (await page.getByRole('combobox', { name, exact: true }).count()) === 0,
  )
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect('undo puts the stage back', async () => (await count()) === before)

  console.log('\na person opened from Team')
  await open(page, '/team?tab=load')
  await page.getByRole('main').getByRole('link').filter({ hasText: /\w/ }).and(page.locator('[href^="/people/"]')).first().click()
  await expect('lands on the Work tab', async () => (await page.getByRole('main').getByRole('tab', { name: 'Work', exact: true }).getAttribute('aria-selected')) === 'true')
  await expect('with Work, Quality and Time only', async () => (await page.getByRole('main').getByRole('tab').allInnerTexts()).map((t) => t.trim()).join() === 'Work,Quality,Time')
  await page.getByRole('main').getByRole('tab', { name: 'Time', exact: true }).click()
  await expect('the lead sees that team member’s stats on the Time tab', says(page, /days present[^]*day by day[^]*work output/))
  await page.context().close()
}

const admin = async () => {
  const page = await signIn(ADMIN)

  console.log('\ncommand palette')
  await open(page, '/dash')
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Search' })
  await palette.waitFor({ timeout: 5_000 })
  await page.keyboard.type('counties')
  await page.keyboard.press('Enter')
  await expect('Ctrl+K, a page name and Enter land on that page', async () => new URL(page.url()).pathname === '/counties')
  await expect('and the palette closes', async () => (await palette.count()) === 0)
  await page.keyboard.press('Control+k')
  await palette.waitFor({ timeout: 5_000 })
  await page.keyboard.type('4192254-2')
  await palette.getByRole('group', { name: /^Orders/ }).waitFor({ timeout: 5_000 })
  await page.keyboard.press('Enter')
  await expect('an order number and Enter land on that order', async () => new URL(page.url()).pathname === '/orders/4192254-2')

  console.log('\nthe order stepper walks the list Orders showed')
  await open(page, '/orders')
  const second = (await page.getByRole('row').nth(2).getByRole('checkbox').getAttribute('aria-label')).replace(/^Select \w+ order /, '')
  await page.getByRole('row').nth(1).getByRole('cell').nth(2).click()
  await page.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname), { timeout: 10_000 })
  await page.getByRole('button', { name: 'Next order in this list' }).click()
  await expect('› opens the second order in the list', async () => new URL(page.url()).pathname === `/orders/${second}`)

  console.log('\nthe orders table resizes, selects and pages')
  await open(page, '/orders?pill=delivered')
  const grip = page.getByRole('separator', { name: 'Resize Property' })
  await grip.focus()
  await page.keyboard.press('ArrowRight')
  const wide = Number(await grip.getAttribute('aria-valuenow'))
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect('arrow keys on a column edge widen it', async () => Number(await grip.getAttribute('aria-valuenow')) === wide + 32)
  await page.getByRole('button', { name: 'View options' }).click()
  await page.getByRole('menuitemcheckbox', { name: '50' }).click()
  await expect('fifty rows a page', async () => /1–50/.test(await page.getByRole('navigation', { name: 'Pages of orders' }).innerText()))
  const ticks = page.getByRole('checkbox', { name: /^Select (?!all)/ })
  await ticks.nth(0).click()
  await ticks.nth(1).click()
  const picked = page.getByRole('region', { name: 'Selected orders' })
  await expect('two ticked rows show two selected', async () => /2 selected/.test(await picked.innerText()))
  await page.getByRole('region', { name: /Arrow keys move/ }).focus()
  await page.keyboard.press('Escape')
  await expect('Esc clears the selection', async () => (await picked.count()) === 0)

  console.log('\ncoming back from an order keeps the sort and the opened row')
  await open(page, '/orders')
  const sortBy = page.getByRole('columnheader', { name: /Property/ })
  await sortBy.getByRole('button').first().click()
  await expect('the column sorts through the address', async () => (await sortBy.getAttribute('aria-sort')) === 'ascending')
  const rowsOf = () => page.locator('tbody tr[data-row-id]')
  const cameBack = (id) => async () => page.evaluate((want) => document.activeElement?.getAttribute('data-row-id') === want && document.activeElement.classList.contains('is-back'), id)
  const third = rowsOf().nth(2)
  const thirdId = await third.getAttribute('data-row-id')
  await third.locator('td').nth(2).click()
  await page.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname))
  await rowsOf().first().waitFor({ state: 'detached' })
  await page.goBack()
  await expect('the column sort is kept', async () => (await sortBy.getAttribute('aria-sort')) === 'ascending')
  await expect('the opened order on the first page is focused and flashing', cameBack(thirdId))
  await page.getByRole('region', { name: /Arrow keys move/ }).focus()
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown')
  await expect('arrowing past the loaded rows loads more', async () => (await rowsOf().count()) > 25)
  const far = rowsOf().nth(30)
  const farId = await far.getAttribute('data-row-id')
  await far.scrollIntoViewIfNeeded()
  await far.locator('td').nth(2).click()
  await page.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname))
  await rowsOf().first().waitFor({ state: 'detached' })
  await page.goBack()
  await expect('an opened order past the first 25 is focused and flashing', cameBack(farId), 8_000)

  console.log('\nthe orders filters sit in one panel, with counts and tags')
  await open(page, '/orders')
  const main = page.getByRole('main')
  const panel = page.getByRole('dialog', { name: 'Filters' })
  const filters = main.getByRole('button', { name: /^Filters( ·|$)/ })
  const facet = (name) => panel.getByRole('combobox', { name, exact: true })
  await expect('the tabs name where, and the Needs you line names what is waiting', async () =>
    (await main.getByRole('tab', { name: /^Open/ }).isVisible()) && (await main.getByRole('tab', { name: /^Delivered/ }).isVisible()) && (await main.getByRole('group', { name: 'Needs you' }).isVisible()),
  )
  await filters.click()
  await expect('Stage, Due, With, Client and More filters are in the panel', async () => {
    for (const name of ['Stage', 'Due', 'With', 'Client', 'More filters']) if (!(await facet(name).isVisible())) return false
    return true
  })
  await facet('Due').click()
  await page.getByRole('option', { name: /^Late\b/ }).click()
  await page.getByRole('button', { name: /^Show \d+ orders?$/ }).click()
  await page.keyboard.press('Escape')
  await expect('Esc closes the panel and returns focus to the Filters button', async () =>
    (await panel.count()) === 0 && /^Filters/.test((await page.evaluate(() => document.activeElement?.textContent ?? '')).trim()),
  )
  const lateTag = main.getByRole('button', { name: 'Remove Due: Late' })
  await expect('a chosen option shows as a removable tag', async () => await lateTag.isVisible())
  await expect('the button counts the filters on', async () => /^Filters · 1$/.test((await filters.innerText()).trim()))
  await expect('the footer says how many it shows', says(page, /\d+ of \d+ open orders/))
  await lateTag.click()
  await expect('removing the tag drops the filter', async () => (await lateTag.count()) === 0)
  await expect('and the count line goes with it', async () => (await main.getByRole('button', { name: 'Clear filters' }).count()) === 0)
  await filters.click()
  await facet('Client').click()
  await page.getByRole('option').first().click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: 'Clear filters' }).click()
  await expect('Clear filters drops every tag', async () => (await main.getByRole('button', { name: /^Remove Client:/ }).count()) === 0)

  console.log('\nthe Needs you line applies a view and clears it')
  const late = main.getByRole('group', { name: 'Needs you' }).getByRole('button', { name: /^Overdue orders\s*\d+/ })
  await late.click()
  await expect('a part shows pressed once applied', async () => (await late.getAttribute('aria-pressed')) === 'true')
  await late.click()
  await expect('and pressing it again clears the view', async () => (await late.getAttribute('aria-pressed')) === 'false')

  console.log('\nthe Stage filter picks stages from a list')
  await filters.click()
  await facet('Stage').click()
  await page.getByRole('option').first().click()
  await page.keyboard.press('Escape')
  await expect('ticking a stage names it as a tag', async () => (await main.getByRole('button', { name: /^Remove Stage:/ }).count()) === 1)
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: 'Clear filters' }).click()

  console.log('\nregister rows reach their detail screen')
  await open(page, '/people')
  await page.getByRole('row', { name: 'Open Uma Sankar’s record' }).click()
  await expect('a roster row opens the person', async () => /\/people\//.test(page.url()))

  console.log('\nperson detail')
  await open(page, '/staff/pd')
  await expect('names the person', says(page, /prasad/))
  await tab(page, 'Work')
  await expect('the work tab renders', says(page, /finished today|inside the stage time/))
  await tab(page, 'Quality')
  await expect('the quality tab renders', says(page, /ratings|defects/))
  await tab(page, 'Access')
  await expect('the access tab spells out the role', says(page, /works the orders|see orders/))

  console.log('\nclient detail')
  await open(page, '/clients/MGR')
  await expect('shows the outstanding balance', says(page, /still owed/))
  await expect('shows what has been invoiced against it', says(page, /invoiced/))
  await expect('and the terms it is billed on', says(page, /payment terms/))
  await tab(page, 'Rates and turnaround')
  await expect('turnaround is stated per product', says(page, /weekends too|24 h/))
  await tab(page, 'Invoices')
  await expect('the invoice register renders', says(page, /inv-\d{4}|part paid/))
  await tab(page, 'Rates and turnaround')
  await expect('prefixes say what they route', says(page, /emailed order whose number starts/))

  console.log('\ninvoice: bill delivered orders, then send it')
  await open(page, '/billing')
  await page.getByRole('main').getByRole('button', { name: 'Actions for Billing' }).click()
  await page.getByRole('menuitem', { name: 'New invoice for one client' }).click()
  const draft = page.getByRole('dialog', { name: 'New invoice' })
  const day = draft.getByRole('textbox', { name: 'Issued' })
  await expect('the draft opens on a client with delivered orders waiting', async () => (await draft.getByRole('combobox', { name: 'Client' }).innerText()).trim() === 'CSS')
  await expect('dated today, with a line per product', async () => (await day.inputValue()) === '08/03/2026' && /72 delivered orders/.test(await draft.innerText()) && /current owner search/i.test(await draft.innerText()))
  await day.fill('09/01/2026')
  await draft.getByRole('button', { name: 'Issue invoice' }).click()
  await expect('a month that has not begun is refused, with the fix', async () => /sep 2026 has not begun .* date it aug 2026 or earlier/i.test(await draft.innerText()))
  await draft.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
  await page.getByRole('tab', { name: 'Unbilled orders' }).click()
  await expect('MGR waits for September, and says so', says(page, /mgr[^]*?bills on 1 sep/i))
  await page.getByRole('button', { name: 'Draft NTC' }).click()
  await expect('the draft opens as its own page', says(page, /draft invoice for ntc[^]*this is a draft/))
  await page.getByRole('main').getByRole('button', { name: 'Issue invoice' }).click()
  await expect('a valid invoice is issued, and the address becomes the invoice', async () => new URL(page.url()).pathname === '/billing/INV-2026-0801')
  await page.goBack()
  await expect('and NTC has nothing left to bill', async () => (await page.getByRole('button', { name: 'Draft NTC' }).count()) === 0)
  await page.getByRole('tab', { name: 'All invoices' }).click()
  const issued = page.getByRole('main').getByRole('row', { name: 'Open INV-2026-0801', exact: true })
  await expect('and heads the register, not yet sent', async () => /not sent/i.test(await issued.innerText()))
  await issued.getByRole('button', { name: 'Send', exact: true }).click()
  const sending = page.getByRole('dialog', { name: /^Send INV-2026-0801/ })
  await expect('sending without a billing email is refused, with the fix', async () => /ntc has no billing email — add one on the client first/i.test(await sending.innerText()))
  await sending.getByRole('button', { name: 'Open NTC' }).click()
  await expect('which opens the client', async () => new URL(page.url()).pathname === '/clients/NTC')
  await sleep(400)
  await page.getByRole('main').getByRole('button', { name: 'Actions for NTC' }).click()
  await page.getByRole('menuitem', { name: 'Edit details' }).click()
  const editing = page.getByRole('dialog', { name: 'Edit NTC' })
  await editing.getByRole('textbox', { name: 'Email' }).fill('billing@ntc.example')
  await editing.getByRole('button', { name: 'Save changes' }).click()
  await expect('the billing email saves', async () => (await editing.count()) === 0)
  await sleep(500)
  await page.goBack()
  await page.getByRole('tab', { name: 'All invoices' }).click()
  await issued.getByRole('button', { name: 'Send', exact: true }).click()
  const mail = page.getByRole('dialog').getByRole('link', { name: 'Send', exact: true })
  await expect('send opens an email to the billing address with the invoice filled in', async () =>
    (await mail.getAttribute('href'))?.startsWith('mailto:billing@ntc.example?subject=Invoice%20INV-2026-0801%20%E2%80%94%20Aug%202026&body='),
  )
  await page.evaluate(() =>
    document.addEventListener(
      'click',
      (e) => {
        if (e.target instanceof Element && e.target.closest('a[href^="mailto:"]')) e.preventDefault()
      },
      true,
    ),
  )
  await mail.click()
  await expect('and marks it sent', async () => (await page.getByRole('dialog').count()) === 0 && !/not sent/i.test(await issued.innerText()))

  console.log('\nprospect page: the stage moves and the flag stays')
  await open(page, '/leads/l1')
  const flag = page.getByRole('main').getByRole('switch', { name: /Flag for follow-up/ })
  await expect('this one starts flagged', async () => flag.isChecked())
  await page.getByRole('main').getByRole('radio', { name: 'Interested' }).click()
  await expect('the stage sticks', says(page, /prospect · interested/))
  await expect('an ordinary move leaves the flag alone', async () => flag.isChecked())

  console.log('\nprospect made a client, with its deal value')
  await page.getByRole('main').getByRole('button', { name: /^Actions for/ }).first().click()
  await page.getByRole('menuitem', { name: 'Edit details' }).click()
  const details = page.getByRole('dialog')
  await details.getByRole('spinbutton', { name: 'Deal value (USD)' }).fill('12000')
  await details.getByRole('button', { name: 'Save changes' }).click()
  await expect('the deal value is kept on the lead', says(page, /deal value\s+\$12,000/))
  await sleep(400)
  await page.getByRole('main').getByRole('button', { name: 'Make a client' }).click()
  const convert = page.getByRole('dialog', { name: 'Make Vanderbilt American Title a client' })
  await expect('the client form starts from the lead', async () =>
    (await convert.getByRole('textbox', { name: 'Client name' }).inputValue()) === 'Vanderbilt American Title' &&
    (await convert.getByRole('textbox', { name: 'Email' }).inputValue()) === 'orders@vandytitle.com' &&
    (await convert.getByRole('textbox', { name: 'Deal value (USD)' }).inputValue()) === '12000',
  )
  await convert.getByRole('textbox', { name: 'Client code' }).fill('VAT')
  await convert.getByRole('button', { name: 'Add client' }).click()
  await expect('the client is created and the dialog closes', async () => (await convert.count()) === 0)
  await sleep(400)
  await page.getByRole('main').getByRole('button', { name: 'Open the client page' }).click()
  await expect('the banner opens the new client', async () => decodeURIComponent(new URL(page.url()).pathname) === '/clients/Vanderbilt American Title')
  await expect('which carries the deal value', says(page, /deal value\s+\$12,000/))

  console.log('\nrecruit joins: the staff record is created and linked')
  await open(page, '/hiring')
  await page.getByRole('button', { name: /^Open Anitha Shetty, / }).click()
  await page.getByRole('dialog', { name: 'Anitha Shetty' }).getByRole('button', { name: 'Mark joined' }).click()
  const join = page.getByRole('dialog', { name: 'Add a person' })
  await expect('the staff form starts from the candidate, the opening and today', async () =>
    (await join.getByRole('textbox', { name: 'Full name' }).inputValue()) === 'Anitha Shetty' &&
    (await join.getByRole('checkbox', { name: 'Typing', exact: true }).isChecked()) &&
    (await join.getByRole('textbox', { name: 'Date of joining' }).inputValue()) === '08/04/2026',
  )
  await join.getByRole('button', { name: 'Next: pay and papers' }).click()
  await join.getByRole('button', { name: 'Add a person' }).click()
  await expect('the recruit joins and the dialog closes', async () => (await join.count()) === 0)
  await expect('joining opens the new person', async () => /^\/people\/[^/]+$/.test(new URL(page.url()).pathname))
  await open(page, '/hiring?tab=Joined%20and%20out')
  await page.getByRole('tabpanel').getByRole('row', { name: 'Open Anitha Shetty', exact: true }).click()
  await page.getByRole('dialog', { name: 'Anitha Shetty' }).getByRole('button', { name: 'Open staff record' }).click()
  await expect('the record opens the new staff record', async () => /^\/people\/[^/]+$/.test(new URL(page.url()).pathname))
  await expect('under the recruit’s name', async () => (await page.getByRole('heading', { level: 1 }).innerText()) === 'Anitha Shetty')

  console.log('\nnew prospect')
  await open(page, '/leads/new')
  const add = page.getByRole('dialog').getByRole('button', { name: 'Add prospect' })
  await add.click()
  await expect('an empty save is refused, with a reason', async () => /a company name is required/.test((await page.getByRole('dialog').innerText()).toLowerCase()))
  report(await page.getByRole('dialog').isVisible(), 'and stays on the form')

  await page.getByRole('textbox', { name: 'Company', exact: true }).fill('Testworth Title Co')
  await page.getByRole('textbox', { name: 'Main contact', exact: true }).fill('Jo Tester')
  await page.getByRole('textbox', { name: 'Their email', exact: true }).fill('not-an-email')
  await add.click()
  await expect('a malformed email is caught', async () => /does not look right/.test((await page.getByRole('dialog').innerText()).toLowerCase()))

  await page.getByRole('textbox', { name: 'Their email', exact: true }).fill('jo@testworth.com')
  await add.click()
  await expect('a lead cannot be saved without a first note', async () => /write a first note/.test((await page.getByRole('dialog').innerText()).toLowerCase()))

  await page.getByRole('textbox', { name: 'What you know so far' }).fill('Spoke to Jo, quoted standard turnaround.')
  await add.click()
  await page.getByRole('button', { name: 'Open' }).click()
  await expect('a valid lead saves and opens', async () => /\/clients\/prospects\/l\d+$/.test(page.url()))
  await expect('and the new lead shows', says(page, /testworth/))
  await expect('carrying the note it was created with', says(page, /spoke to jo/))

  console.log('\nnew order')
  await open(page, '/orders/new')
  const create = page.getByRole('button', { name: 'Create order' })
  await create.click()
  await expect(
    'an order without an address is refused, with a reason',
    says(page, /property address is required/),
  )
  report(page.url().includes('/orders/new'), 'and stays on the form')

  await page.getByRole('textbox', { name: 'Address' }).fill('12 Journey St, Johnstown')
  await page.getByRole('combobox', { name: 'County' }).click()
  await page.getByRole('option', { name: 'Cambria, PA', exact: true }).click()
  await page.getByRole('textbox', { name: 'Buyer or borrower' }).fill('Jo Tester')
  await create.click()
  await expect('a valid order saves and opens', async () => /^\/orders\/\d+-\d+$/.test(new URL(page.url()).pathname))
  const number = new URL(page.url()).pathname.split('/').pop()
  await expect(
    'under the address it was given, with its number',
    async () =>
      (await page.getByRole('heading', { level: 1 }).innerText()).includes('12 Journey St') && (await page.getByRole('main').innerText()).includes(number),
  )
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Orders', exact: true }).click()
  await page.getByRole('main').getByRole('searchbox').first().fill(number)
  await expect(
    'and it is in the order register',
    async () =>
      new RegExp(`^\\s*${number}\\s[\\s\\S]*12 Journey St, Johnstown\\s+Cambria, PA`).test(
        await page.getByRole('main').getByRole('row', { name: `Open order ${number}`, exact: true }).innerText({ timeout: 500 }),
      ),
  )

  await page.getByRole('main').getByRole('button', { name: `Quick look at order ${number}` }).click()
  const peek = page.getByRole('dialog')
  await expect('the quick look shows the address', async () => (await peek.innerText()).includes('12 Journey St'))
  await peek.getByRole('button', { name: 'Open the order' }).click()
  await expect('and Open the order lands on the page', async () => new URL(page.url()).pathname === `/orders/${number}`)

  console.log('\nmissing records')
  for (const [path, what] of [
    ['/staff/nobody', 'person'],
    ['/clients/NOPE', 'client'],
    ['/leads/nope', 'lead'],
  ]) {
    await open(page, path)
    await expect(`a missing ${what} says so rather than blanking`, says(page, /not here/))
  }

  console.log('\nold addresses land on the new ones')
  const selected = async (name) => (await page.getByRole('main').getByRole('tab', { name, exact: true }).getAttribute('aria-selected', { timeout: 500 })) === 'true'
  await open(page, '/company?tab=Roles')
  await expect('/company?tab=Roles opens Settings › Roles and access', async () => {
    const u = new URL(page.url())
    return u.pathname === '/settings/roles' && !u.searchParams.has('tab') && (await page.getByRole('main').getByRole('heading', { name: 'Roles and access', level: 1 }).count()) === 1
  })
  await open(page, '/leave?apply=leave')
  await expect('/leave?apply=leave opens My time with the leave form', async () =>
    new URL(page.url()).pathname === '/me/time' && (await page.getByRole('dialog', { name: 'When are you off?' }).count()) === 1,
  )
  await open(page, '/staff/pd?tab=Work')
  await expect('/staff/pd?tab=Work opens the person on Work', async () => new URL(page.url()).pathname === '/people/pd' && (await selected('Work')))
  await page.context().close()
}

const OTHER = '4192254-2'
const VIEW_ONLY = 'You can view this order. Only the people on it can change it.'
const scopeRadio = (page, name) => page.getByRole('main').getByRole('radio', { name })

const readAll = async () => {
  const page = await signIn(STAFF)
  await open(page, '/orders')
  await expect('staff open Orders on Mine', async () => (await scopeRadio(page, 'Mine').getAttribute('aria-checked')) === 'true')
  await scopeRadio(page, 'All orders').click()
  await expect('All orders lists every open order', async () => new URL(page.url()).searchParams.get('scope') === 'all' && (await text(page)).includes(OTHER.toLowerCase()))
  await page.getByRole('row', { name: `Open order ${OTHER}` }).click()
  await expect('an order opened from All orders steps through the whole list', async () => /1 of \d+/.test(await page.getByRole('group', { name: 'Orders in your list' }).innerText()))
  await page.getByRole('button', { name: 'Next order in this list' }).click()
  await expect('and › moves to the next order in it', async () => new URL(page.url()).pathname !== `/orders/${OTHER}` && (await page.getByText(VIEW_ONLY).count()) + (await page.locator('#work').count()) > 0)
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Search' })
  await palette.waitFor({ timeout: 5_000 })
  await page.keyboard.type(OTHER)
  await expect('the palette finds an order that is not theirs', async () => (await palette.getByRole('group', { name: /^Orders/ }).innerText()).includes(OTHER))
  await page.keyboard.press('Escape')
  await open(page, `/orders/${OTHER}`)
  await expect('another person’s order opens with the view-only banner', async () => (await page.getByText(VIEW_ONLY).count()) === 1)
  await expect('and offers no step', async () => (await page.locator('#work [data-primary]').count()) === 0)
  await expect('its stages still show on Details', async () => (await page.locator('#rail').innerText()).trim().length > 0)
  await open(page, `/orders/${OTHER}?tab=Notes`)
  await expect('Notes offers no note box', async () => (await page.locator('#notes').count()) === 1 && (await page.getByRole('main').getByRole('textbox', { name: 'Add a note' }).count()) === 0)
  await open(page, `/orders/${OTHER}?tab=Credit%20Card`)
  await expect('Credit card shows the charges and offers no Add entry', async () => (await page.locator('#charges').count()) === 1 && (await page.locator('#charges').getByRole('button', { name: 'Add entry' }).count()) === 0)
  await open(page, `/orders/${OTHER}?tab=History`)
  await expect('History still shows', async () => (await page.locator('#activity').innerText()).trim().length > 0)
  await open(page, `/orders/${OTHER}`)
  await page.getByRole('button', { name: /^More actions|^Actions for/ }).first().click()
  await expect('⋯ offers only what reading needs', async () => {
    const items = await page.getByRole('menuitem').allInnerTexts()
    return items.length > 0 && items.every((t) => /links/i.test(t))
  })
  await page.keyboard.press('Escape')
  await page.context().close()
}

const withoutReadAll = async () => {
  const page = await signIn(ADMIN)
  await open(page, '/roles/staff')
  await page.getByRole('main').getByRole('tab', { name: /^Sensitive data/ }).click()
  await page.getByRole('main').getByRole('switch', { name: 'See all orders' }).click()
  await page.getByRole('main').getByRole('button', { name: 'Save role' }).click()
  const ask = page.getByRole('dialog')
  await ask.locator('textarea').fill('Staff see their own orders only')
  await ask.getByRole('button', { name: 'Save role' }).click()
  await expect('the admin takes See all orders off the Staff role', async () => (await page.getByRole('dialog').count()) === 0 && new URL(page.url()).pathname.startsWith('/settings'))
  await page.goto(BASE + '/signin', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('textbox', { name: 'Work Email' }).fill(STAFF)
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 })
  await open(page, '/orders')
  await expect('staff without it get no All orders switch', async () => (await page.getByRole('main').getByRole('heading', { name: 'Orders' }).count()) > 0 && (await scopeRadio(page, 'All orders').count()) === 0)
  await open(page, `/orders/${OTHER}`)
  await expect('and another person’s order stays closed to them', async () => (await page.getByRole('main').getByRole('heading', { name: 'Not one of yours' }).count()) === 1)
  await page.context().close()
}

const SERVER_ORDER = {
  id: '00000000-0000-4000-8000-000000000071', number: 'ORD-00071', client_id: 'c1', client_code: 'MGR', client_name: 'Meridian Title', product_id: 'p1', product_code: 'FS', product_name: 'Full search',
  client_file_number: null, tier: 'standard', status: 'search', resume_status: null, standing: 'open', sla_standing: null, property_street: '71 Main St', property_city: 'Pittsburgh', property_state: 'PA', property_zip: null, county_id: null,
  received_at: '2026-11-19T10:00:00Z', promise_hours: 48, turnaround_hours: 48, due_at: '2026-11-21T10:00:00Z', paused_at: null, delivered_at: null, delivery_method: null, parcel_number: null, effective_on: null, instructions: null,
  rate_card_id: null, fee: null, fee_breakdown: null, cancelled_at: null, cancelled_by_id: null, cancel_reason: null, cancel_note: null, reopened_at: null, reopened_by_id: null, reopen_reason: null, reopen_note: null, lock_version: 1,
  stages: [], sent_back: false, charge_count: 1,
}
const NOT_YOURS = 'Only someone working this order can do that.'

const serverReadOnly = async () => {
  const viewer = { targets: [], may_start: false, may_note: false, may_rate: false, may_add_charge: false, refusals: { note: NOT_YOURS, start: NOT_YOURS, add_charge: 'Only the person on the stage can record a charge.' } }
  const writes = []
  const context = await browser.newContext()
  await context.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const url = new URL(route.request().url())
    const me = { account_id: 'acc-staff', tenant_id: '00000000-0000-4000-8000-0000000000aa', email: 'sam@example.test', name: 'Sam Staff', company: 'keystone', company_name: 'Keystone Abstract', session_id: 's1', remember: false, expires_at: new Date(Date.now() + 86_400_000).toISOString(), idle_minutes: 60, capabilities: ['orders.view', 'orders.read_all', 'orders.work', 'orders.move.own', 'orders.charges'], withheld: [] }
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: me })
    if (url.pathname === '/api/auth/csrf') return route.fulfill({ json: { token: 't' } })
    if (url.pathname === '/api/orders') return route.fulfill({ json: [SERVER_ORDER] })
    if (url.pathname === `/api/orders/${SERVER_ORDER.id}`) {
      return route.fulfill({ json: { ...SERVER_ORDER, events: [], buyers: [], sellers: [], notes: [], activity: [], viewer, costs: [{ id: 'k1', description: 'County copy', amount: '18.00', billable: true, kind: 'county_copy', payee: 'Allegheny County', paid_how: 'company_card', has_receipt: true, recorded_by_id: 'acc-other', recorded_by_name: 'Pavan Kumar', created_at: '2026-11-19T12:00:00Z' }] } })
    }
    if (route.request().method() === 'POST' && url.pathname.startsWith('/api/orders/')) {
      writes.push(url.pathname)
      return route.fulfill({ status: 403, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'orders.not_your_order', detail: NOT_YOURS }) })
    }
    return route.abort()
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => failures.push(`server staff threw: ${e.message}`))
  await open(page, `/orders/${SERVER_ORDER.number}?tab=Credit%20Card`)
  await expect('on the server, another person’s order shows the view-only banner', async () => (await page.getByText(VIEW_ONLY).count()) === 1, 10_000)
  await expect('with its charges and amounts, and no Add entry', async () =>
    (await page.locator('#charges').innerText()).includes('$18.00') && (await page.locator('#charges').getByRole('button', { name: 'Add entry' }).count()) === 0,
  )
  await open(page, `/orders/${SERVER_ORDER.number}?tab=Notes`)
  await expect('and no note box', async () => (await page.locator('#notes').count()) === 1 && (await page.getByRole('main').getByRole('textbox', { name: 'Add a note' }).count()) === 0, 10_000)
  viewer.may_note = true
  await page.reload({ waitUntil: 'domcontentloaded' })
  const note = page.getByRole('main').getByRole('textbox', { name: 'Add a note' })
  await note.waitFor({ timeout: 10_000 })
  await note.fill('Checked the county copy')
  await page.getByRole('main').getByRole('button', { name: 'Add note' }).click()
  await expect('a write the server refuses is refused and its reason shown', async () => writes.some((w) => w.endsWith('/notes/add')) && (await page.getByText(NOT_YOURS).count()) > 0, 10_000)
  await context.close()
}

const chat = async () => {
  const page = await signIn(STAFF)
  await page.setViewportSize({ width: 1280, height: 800 })
  const button = page.getByRole('button', { name: /^Chat, \d+ unread$/ })
  const panel = page.getByRole('complementary', { name: 'Chat' })
  await button.click()
  await expect('the chat button opens the panel over the page and moves focus into it', async () => (await panel.getAttribute('data-mode')) === 'floating' && (await panel.evaluate((el) => el.contains(document.activeElement))))
  const group = panel.getByRole('button', { name: 'New group' })
  await expect('staff are refused a group, and told whom to ask', async () => {
    const why = await group.getAttribute('aria-describedby')
    return (await group.isDisabled()) && !!why && /^You need permission to make groups\. Ask .+ to make one for you\.$/.test((await page.locator(`[id="${why}"]`).innerText()).trim())
  })
  await panel.getByRole('button', { name: /^Harry Whitfield/ }).click()
  await expect('a conversation opens in the panel', async () => (await panel.getByRole('heading', { name: 'Harry Whitfield' }).count()) === 1)
  await expect('focus stays in the panel when the conversation opens', async () => panel.evaluate((el) => el.contains(document.activeElement)))
  const box = panel.getByRole('combobox', { name: 'Message Harry Whitfield' })
  await box.click()
  await box.pressSequentially('@Har')
  const mention = panel.getByRole('option', { name: /Harry Whitfield/ })
  await expect('typing @ suggests the people in the conversation', async () => (await mention.count()) === 1)
  await mention.click()
  await box.pressSequentially('the county copy is in')
  await expect('picking a suggestion writes the mention', async () => (await box.inputValue()) === '@Harry Whitfield the county copy is in')
  await box.press('Enter')
  await expect('Enter sends the message and empties the box', async () => (await box.inputValue()) === '' && (await panel.getByText('the county copy is in').count()) > 0)
  await page.keyboard.press('f')
  await expect('f inside the panel finishes nothing and leaves the panel open', async () => (await panel.count()) === 1 && new URL(page.url()).pathname === '/mywork', 0)
  await page.keyboard.press('Escape')
  await expect('Esc closes the panel and returns focus to the chat button', async () => (await panel.count()) === 0 && (await button.evaluate((el) => el === document.activeElement)))
  await page.keyboard.press('c')
  await expect('c opens chat on the conversation it was on', async () => (await panel.getByRole('heading', { name: 'Harry Whitfield' }).count()) === 1)
  await open(page, '/orders')
  await expect('the panel stays open on the next screen', async () => (await panel.count()) === 1)
  await page.setViewportSize({ width: 1700, height: 900 })
  await expect('at 1700 px the panel docks beside the page', async () => (await panel.getAttribute('data-mode')) === 'docked')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect('on a phone the panel gives way to the chat page', async () => (await panel.count()) === 0)
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('link', { name: /^Chat/ }).click()
  await expect('the bottom bar opens /chat', async () => new URL(page.url()).pathname === '/chat')
  await page.getByRole('main').getByRole('link', { name: /^Harry Whitfield/ }).click()
  await expect('a conversation opens at its own address', async () => new URL(page.url()).pathname === '/chat/c4')
  await page.goBack()
  await expect('Back returns to the list', async () => new URL(page.url()).pathname === '/chat')
  await page.context().close()
}

const PERSONAL = ['My work', 'Orders', 'Counties', 'My time', 'My pay']
const MENUS = [
  ['staff', STAFF, PERSONAL],
  ['QC', QC, PERSONAL.toSpliced(2, 0, 'Team')],
  ['lead', LEAD, ['Overview', 'My work', 'Orders', 'Team', 'Approvals', 'Counties', 'Reports', 'Performance', 'Team time', 'My time', 'My pay']],
  ['admin', ADMIN, ['Overview', 'Orders', 'Team', 'Approvals', 'Clients', 'Billing', 'People', 'Performance', 'Team time', 'Payroll', 'Hiring', 'Petty cash', 'Reports', 'Settings', 'My time', 'My pay']],
]

const menu = async () => {
  for (const [role, email, names] of MENUS) {
    const page = await signIn(email)
    const links = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link')
    const shown = async () => (await links.allInnerTexts()).map((t) => t.split('\n')[0].trim())
    await expect(`the ${role} menu is ${names.join(', ')}`, async () => (await shown()).join() === names.join())
    for (const [i, name] of names.entries()) {
      await links.nth(i).click()
      await expect(`${name} opens for ${role}`, async () => {
        const refused = /can’t open this screen/i.test(await text(page)) || (await page.getByRole('main').getByRole('heading', { name: /^Not open to/ }).count()) > 0
        return !refused && (await links.nth(i).getAttribute('aria-current')) === 'page'
      })
    }
    await page.context().close()
  }
}

const firstVisit = async () => {
  const context = await browser.newContext()
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated', message: 'Sign in' } }) }),
  )
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 15_000 })
  await expect('a signed-out first visit settles on the sign-in page', async () => new URL(page.url()).pathname === '/signin', 10_000)
  await expect('the sign-in form shows', async () => (await page.getByRole('main').getByRole('textbox', { name: 'Work Email' }).count()) > 0)
  await sleep(2_000)
  await expect('it stays on the sign-in page', async () => new URL(page.url()).pathname === '/signin', 0)
  await expect('it throws no update-depth error', async () => !errors.some((e) => e.includes('Maximum update depth') || e.includes('#185')), 0)
  await context.close()
}

try {
  for (const [role, journey] of [
    ['staff', staff],
    ['see all orders', readAll],
    ['a role without See all orders', withoutReadAll],
    ['a read-only order on the server', serverReadOnly],
    ['send back', sendBack],
    ['appearance', appearance],
    ['lead', lead],
    ['admin', admin],
    ['menu', menu],
    ['chat', chat],
    ['first visit', firstVisit],
  ]) {
    console.log(`\n${role} journey`)
    await journey().catch((e) => report(false, `the ${role} journey stopped: ${e.message.split('\n')[0]}`))
  }
} finally {
  await browser.close().catch(() => {})
}

console.log(failures.length ? `\n${failures.length} failed:\n  ` + failures.join('\n  ') : '\nall journeys passed')
process.exit(failures.length ? 1 : 0)
