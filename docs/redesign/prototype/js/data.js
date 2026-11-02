window.D = (() => {
  const NOW = Date.UTC(2026, 7, 3, 17, 30)
  const H = 3600e3

  const company = { name: 'Firstkey Title', plan: 'Professional · 12 seats', state: 'PA', mailbox: 'orders@firstkeytitle.titlecrm.com' }
  const workspaces = [
    { i: 'FT', n: 'Firstkey Title', plan: 'Professional · 12 seats', current: true },
    { i: 'PS', n: 'Peach State Abstract', plan: 'Professional · 8 seats' },
    { i: 'BT', n: 'Bluegrass Title Svc', plan: 'Starter · 4 seats' },
  ]

  const caps = {
    staff: ['own', 'qc'],
    lead: ['own', 'all', 'assign', 'qc'],
    admin: ['own', 'all', 'assign', 'qc', 'pricing', 'config', 'people', 'export'],
  }
  const personas = {
    staff: { id: 'us', name: 'Uma Sankar', role: 'Staff', first: 'Uma', email: 'uma.sankar@firstkeytitle.com' },
    lead: { id: 'sk', name: 'Ashok S', role: 'Lead', first: 'Ashok', email: 'ashok.s@firstkeytitle.com' },
    admin: { id: 'hw', name: 'Harry Whitfield', role: 'Company admin', first: 'Harry', email: 'harry.whitfield@firstkeytitle.com' },
  }

  const statuses = {
    search: { n: 'Search', c: '#3B82F6', g: 'main' },
    wip: { n: 'WIP', c: '#6366F1', g: 'main' },
    sq: { n: 'Search QC', c: '#8B5CF6', g: 'main' },
    typing: { n: 'Typing', c: '#A855F7', g: 'main' },
    tqc: { n: 'Typing QC', c: '#C026D3', g: 'main' },
    rts: { n: 'RTS', c: '#06B6D4', g: 'main' },
    upload: { n: 'Upload', c: '#10B981', g: 'main' },
    docreq: { n: 'Doc Req', c: '#EAB308', g: 'exc' },
    hold: { n: 'Hold', c: '#F97316', g: 'exc' },
    fee: { n: 'Fee Approval', c: '#F59E0B', g: 'exc' },
    eff: { n: 'Eff Date', c: '#EC4899', g: 'exc' },
    clar: { n: 'Clarification', c: '#14B8A6', g: 'exc' },
    sent: { n: 'Sent', c: '#0F7B4F', g: 'end' },
    canc: { n: 'Canceled', c: '#94A3B8', g: 'end' },
  }
  const stages = [
    { k: 'search', n: 'Search', dept: 'Search', share: 50 },
    { k: 'sq', n: 'Search QC', dept: 'Search QC', share: 11, pair: 'search' },
    { k: 'typing', n: 'Typing', dept: 'Typing', share: 25 },
    { k: 'tqc', n: 'Typing QC', dept: 'Typing QC', share: 10, pair: 'typing' },
    { k: 'rts', n: 'RTS', dept: 'RTS', share: 4 },
  ]
  const stageOrder = { search: 0, wip: 0, sq: 1, typing: 2, tqc: 3, rts: 4, upload: 4, sent: 5 }

  const departments = [
    { n: 'Search', what: 'Title search', step: 1 },
    { n: 'Search QC', what: 'Check the search', step: 2, checks: 'Search' },
    { n: 'Typing', what: 'Data entry', step: 3 },
    { n: 'Typing QC', what: 'Check the typing', step: 4, checks: 'Typing' },
    { n: 'RTS', what: 'Ready to send — final upload', step: 5 },
    { n: 'Doc Req', what: 'Chasing a missing document', step: null },
  ]

  const S = (id, n, dep, role, cap, load, done, avail, shift, extra = {}) => ({ id, n, dep, role, cap, load, done, avail, shift, ...extra })
  const staff = [
    S('us', 'Uma Sankar', ['Search'], 'Staff', 19, 15, 11, 'Available', 'US shift', { lvl: 'Level 3', email: 'uma.sankar@firstkeytitle.com', q: 4.62 }),
    S('sm', 'Sathya Moorthy', ['Search'], 'Staff', 20, 17, 12, 'Available', 'US shift', { lvl: 'Level 3', q: 4.95 }),
    S('dn', 'Devendra N', ['Search'], 'Staff', 18, 13, 9, 'Available', 'US shift', { lvl: 'Level 3', q: 4.96 }),
    S('ap', 'Asha P', ['Search'], 'Staff', 17, 12, 10, 'Available', 'US shift', { lvl: 'Level 1', q: 4.92 }),
    S('kv', 'Kavitha V', ['Search'], 'Staff', 18, 14, 10, 'Available', 'US shift', { lvl: 'Level 2', q: 4.94 }),
    S('rm', 'Rajesh M', ['Search'], 'Staff', 18, 16, 11, 'Available', 'US shift', { lvl: 'Level 2', q: 4.9 }),
    S('sr', 'Suresh R', ['Search'], 'Staff', 18, 18, 13, 'Available', 'US shift', { lvl: 'Level 2', q: 4.96 }),
    S('pd', 'Prasad M D', ['Search'], 'Staff', 14, 0, 0, 'On leave', 'US shift', { lvl: 'Level 1', q: 4.95 }),
    S('jr', 'JP Ramesh', ['Search QC'], 'Staff', 25, 21, 18, 'Available', 'India day', { q: 4.97 }),
    S('sn', 'Satheesh N', ['Search QC'], 'Staff', 24, 0, 0, 'On leave', 'India day', { q: 4.93 }),
    S('ma', 'Mamatha A', ['Search QC'], 'Staff', 23, 23, 17, 'Available', 'India day', { q: 4.95 }),
    S('kb', 'Keerthi B', ['Search QC'], 'Staff', 20, 20, 15, 'Available', 'India day', { q: 4.94 }),
    S('ln', 'Lalitha N', ['Search QC'], 'Staff', 20, 15, 14, 'Available', 'India day', { q: 4.96 }),
    S('sk', 'Ashok S', ['Typing', 'Typing QC'], 'Lead', 18, 11, 8, 'Available', 'India day', { q: 4.94, conflict: true, email: 'ashok.s@firstkeytitle.com' }),
    S('pn', 'Pavan Kumar', ['Typing'], 'Staff', 16, 16, 12, 'Available', 'India day', { q: 4.97 }),
    S('dk', 'Dilli Kumari', ['Typing'], 'Staff', 22, 22, 7, 'Available', 'India day', { q: 4.88 }),
    S('dp', 'Dilli Prasad', ['Typing'], 'Staff', 18, 18, 12, 'Available', 'India day', { q: 4.96 }),
    S('hs', 'Harika S', ['Typing'], 'Staff', 18, 18, 11, 'Available', 'India day', { q: 4.93 }),
    S('bn', 'Bhavani N', ['Typing'], 'Staff', 18, 17, 12, 'Available', 'India day', { q: 4.95 }),
    S('jb', 'Jyotheesh B', ['Typing'], 'Staff', 14, 0, 0, 'Off shift', 'India day', { q: 4.91 }),
    S('md', 'Damodaran M', ['Typing QC'], 'Staff', 34, 34, 20, 'Available', 'India day', { q: 4.95 }),
    S('ur', 'Uma Reddy', ['Typing QC'], 'Staff', 35, 17, 15, 'Available', 'India day', { q: 4.96 }),
    S('sv', 'Sirisha V', ['Typing QC'], 'Staff', 30, 30, 18, 'Available', 'India day', { q: 4.92 }),
    S('gk', 'Gowthami K', ['RTS'], 'Staff', 37, 16, 16, 'Available', 'Early', { q: 4.97 }),
    S('nb', 'Neil Barrow', ['RTS'], 'Staff', 39, 22, 18, 'Available', 'Early', { q: 4.93 }),
    S('tr', 'Tara R', ['RTS'], 'Staff', 30, 14, 12, 'Available', 'Early', { q: 4.95 }),
    S('vs', 'Vikki Sankar', ['Doc Req'], 'Staff', 18, 0, 0, 'On leave', 'India day', { q: 4.9 }),
    S('hw', 'Harry Whitfield', [], 'Company admin', 0, 0, 0, 'Available', 'India day', { email: 'harry.whitfield@firstkeytitle.com' }),
  ]
  const shifts = { 'India day': '09:30–18:30', 'US shift': '15:30–00:30', Early: '06:30–15:30' }

  const clients = [
    { code: 'MGR', n: 'MGR Title Group', terms: 'Net 30', orders: 1436, billed: 1113, inv: 99613.58, paid: 73382.59, email: 'orders@mgrtitle.com', phone: '(412) 555-0141', active: true, tz: 'Eastern' },
    { code: 'CSS', n: 'CSS Settlement Services', terms: 'Net 30', orders: 812, billed: 790, inv: 21852.0, paid: 10046.0, email: 'helpdesk@csssettle.com', phone: '(304) 555-0188', active: true, tz: 'Eastern' },
    { code: 'NJ', n: 'NJ Land Title', terms: 'Net 30', orders: 214, billed: 214, inv: 3540.02, paid: 1905.02, email: null, phone: null, active: true, tz: 'Eastern' },
    { code: 'MJ', n: 'Morris James', terms: 'Net 15', orders: 18, billed: 16, inv: 1066.0, paid: 495.0, email: 'contact@morrisjames.com', phone: '(302) 555-0110', active: true, tz: 'Eastern' },
    { code: 'NTC', n: 'National Title Co', terms: 'Per order', orders: 9, billed: 9, inv: 123.0, paid: 53.0, email: null, phone: null, active: true, tz: 'Central' },
    { code: 'RTL', n: 'Ridgeline Title', terms: 'Net 45', orders: 42, billed: 40, inv: 1218.0, paid: 1218.0, email: 'opratt@ridgelinetitle.com', phone: null, active: false, tz: 'Mountain' },
  ]
  const products = [
    ['COS', 'Current Owner Search', 21], ['TOS', 'Two Owner Search', 29], ['Update', 'Update / bring-down', 18], ['PRLP', 'Legal & Vesting', 29],
    ['LIEN', 'Lien Search', 23], ['10Y', '10 year search', 24], ['20Y', '20 year search', 30], ['30Y', '30 year search', 34], ['40Y', '40 year search', 40], ['FS+', 'Full search plus', 48],
  ].map(([code, n, fee]) => ({ code, n, fee }))

  const A = (search, sq, typing, tqc, rts) => ({ search, sq, typing, tqc, rts })
  const O = (id, cl, pr, st, state, co, prop, bor, due, a, extra = {}) => ({ id, cl, pr, st, state, co, prop, bor, due, recv: due - 24, a, fee: products.find((p) => p.code === pr).fee, ...extra })
  const orders = [
    O('4192254-2', 'MGR', 'LIEN', 'search', 'PA', 'Cambria', '118 Sara Ln, Johnstown', 'Daniel Kopko', -6, A(null, null, null, null, null), { age: '6h in Search' }),
    O('4192033-2', 'MGR', 'LIEN', 'sq', 'PA', 'Luzerne', '42 Ridge Rd, Wilkes-Barre', 'Maria Tomczak', -2, A('us', 'jr', 'sk', null, null), { age: '3h in Search QC' }),
    O('4192337-1', 'MGR', 'PRLP', 'search', 'CT', 'West Haven', '88 Elm St, West Haven', 'Kevin Brandt', 2, A('vs', 'sn', 'pn', null, null), { age: '2h in Search', behind: 'Search' }),
    O('4192345-1', 'MGR', 'PRLP', 'typing', 'CT', 'Killingworth', '12 Roast Meat Hill Rd, Killingworth', 'Linda Ferrante', 5, A('vs', 'sn', 'sk', 'sk', null), { age: '1h in Typing', self: 'tqc' }),
    O('4192361-1', 'CSS', 'PRLP', 'docreq', 'AK', 'Palmer', '2201 Bogard Rd, Wasilla', 'Tyler Hanlon', 9, A('sm', 'jr', 'pn', null, null), { age: '11h in Doc Req', flag: 'Waiting on client — clock paused' }),
    O('4192321-1', 'CSS', 'TOS', 'tqc', 'TN', 'Williamson', '1194 Faxon Ave, Franklin', 'Rachel Odom', 14, A('us', 'jr', 'dk', 'md', null), { age: '2h in Typing QC' }),
    O('4192401-1', 'NJ', 'COS', 'wip', 'GA', 'McIntosh', '2099 Susie Baker Rd NE, Townsend', 'James Whitlock', 21, A('dn', null, null, null, null), { age: '3h in WIP' }),
    O('4192410-1', 'MGR', 'Update', 'sent', 'KY', 'Boyd', '307 Honchell Hill Rd, Ashland', 'Carol Dunbar', -40, A('us', 'sn', 'dk', 'md', 'gk'), { age: 'Delivered', sentLate: false, rated: true }),
    O('4193512-1', 'MGR', 'COS', 'search', 'PA', 'Cambria', '611 Bedford St, Johnstown', 'Helen Marsh', 7, A('us', 'ma', 'pn', 'ur', 'nb'), { age: '1h in Search' }),
    O('4193515-1', 'CSS', 'TOS', 'search', 'PA', 'Luzerne', '19 Pine Hollow Rd, Hazleton', 'Victor Ames', 11, A('us', 'kb', 'dp', 'sv', 'gk'), { age: '40m in Search' }),
    O('4193519-1', 'MGR', 'LIEN', 'search', 'TN', 'Shelby', '4410 Poplar Ave, Memphis', 'Grace Lowry', 16, A('us', 'jr', 'hs', 'md', 'tr'), { age: '20m in Search' }),
    O('4193524-1', 'NJ', 'PRLP', 'search', 'GA', 'Fulton', '85 Peachtree Pl NE, Atlanta', 'Omar Haddad', 19, A('us', 'ln', 'bn', 'ur', 'nb'), { age: '10m in Search' }),
    O('4193527-1', 'CSS', 'TOS', 'search', 'PA', 'Cambria', '27 Main St, Ebensburg', 'Paula Greer', 23, A('sr', null, null, 'md', 'gk'), { age: '30m in Search' }),
    O('4193528-1', 'NJ', 'PRLP', 'search', 'GA', 'Fulton', '1200 Ponce de Leon Ave, Atlanta', 'Ian Becker', 23, A('dn', null, null, 'ur', 'nb'), { age: '30m in Search' }),
    O('4193529-1', 'MJ', 'LIEN', 'search', 'CT', 'West Haven', '5 Captain Thomas Blvd, West Haven', 'Nora Pike', 23, A('kv', null, null, null, 'tr'), { age: '30m in Search' }),
    O('4192288-1', 'MGR', '20Y', 'hold', 'PA', 'Allegheny', '930 Penn Ave, Pittsburgh', 'Samuel Ortiz', 18, A('sm', 'ma', null, null, null), { age: '5h in Hold', flag: 'Client asked to hold until the payoff letter arrives' }),
    O('4192299-1', 'CSS', 'FS+', 'fee', 'WV', 'Kanawha', '1204 Ohio Ave, Dunbar', 'Beth Collins', 30, A('rm', 'kb', null, null, null), { age: '2h in Fee Approval', flag: 'Copy fees over $50 — waiting on client approval' }),
    O('4192305-1', 'MGR', 'TOS', 'rts', 'KY', 'Boyd', '77 Winchester Ave, Ashland', 'Derek Hale', 3, A('sr', 'ln', 'bn', 'ur', 'nb'), { age: '40m in RTS' }),
    O('4192311-1', 'NTC', 'COS', 'upload', 'TN', 'Williamson', '302 Main St, Franklin', 'Amy Sato', 6, A('kv', 'jr', 'hs', 'sv', 'gk'), { age: '15m in Upload' }),
    O('4192318-1', 'MGR', '40Y', 'typing', 'PA', 'Luzerne', '210 S River St, Wilkes-Barre', 'Frank Novak', 26, A('ap', 'ma', 'dk', 'md', 'tr'), { age: '2h in Typing' }),
    O('4192326-1', 'MJ', 'Update', 'eff', 'CT', 'Killingworth', '41 Route 81, Killingworth', 'Ruth Allen', 12, A('kv', 'kb', null, null, null), { age: '4h in Eff Date', flag: 'Effective date must follow the new mortgage' }),
    O('4192331-1', 'CSS', 'COS', 'clar', 'GA', 'McIntosh', '14 Ocean Hwy, Darien', 'Leo Grant', 15, A('dn', 'ln', null, null, null), { age: '1h in Clarification', flag: 'Two parcels on the order — asked which one' }),
    O('4192207-1', 'MGR', 'LIEN', 'sent', 'PA', 'Cambria', '45 Lincoln St, Johnstown', 'Mia Ruiz', -20, A('sm', 'jr', 'pn', 'md', 'nb'), { age: 'Delivered', sentLate: true, rated: true }),
    O('4192199-1', 'NJ', 'COS', 'canc', 'GA', 'Fulton', '9 Marietta St, Atlanta', 'Tom Baker', -10, A('dn', null, null, null, null), { age: 'Canceled' }),
  ]

  const stats = { pastDue: 2, soon: 1, open: 76, unassigned: 32, onTime: 90.1, deliveries30: 252, late30: 25, arrived: 90, placed: 418, stages: 450, received: 90, delivered: 9, moving: 81 }
  const hourly = [10, 11, 9, 12, 10, 9, 11, 10, 8]

  const rules = [
    { id: 'r1', n: 'Department membership', k: 'Blocks', lock: true, when: 'every stage', then: 'Only a member of that stage’s department may take it', eff: 'removed someone 450 times' },
    { id: 'r5', n: 'LIEN typing group', k: 'Routes', when: 'product is LIEN and stage is Typing', then: 'only Ashok S, Pavan Kumar or Bhavani N', eff: 'changed the answer 14 times of 90' },
    { id: 'r6', n: 'State and county coverage', k: 'Covers', when: 'Search and Search QC', then: 'only someone who covers that state, and that county if counties were named', eff: 'changed the answer 22 times' },
    { id: 'r7', n: 'Product coverage', k: 'Covers', when: 'Search and Search QC', then: 'only someone who works that product', eff: 'changed the answer 9 times' },
    { id: 'r2', n: 'Availability', k: 'Blocks', when: 'every stage', then: 'skip anyone on leave or off shift', eff: 'removed someone 61 times' },
    { id: 'r3', n: 'Daily target', k: 'Blocks', when: 'every stage', then: 'never load anyone past their target', eff: 'made 32 exceptions' },
    { id: 'r4', n: 'Self-review', k: 'Blocks', lock: true, when: 'QC stages', then: 'never the person who did the paired stage', eff: 'changed the answer 6 times' },
    { id: 'r8', n: 'Fill the emptiest first', k: 'Prefers', lock: true, when: 'always', then: 'pick whoever is furthest below their target', eff: 'decided every placement' },
  ]
  const exceptions = [
    { why: 'Everyone at their daily target', n: 32, split: 'Search QC ×15, Typing ×12, Typing QC ×4, Search ×1', fix: 'Raising a target or adding someone to the department clears all of these.', rows: [
      ['4193521-1', 'MGR', 'Cambria, PA', 'Search QC', 'COS'], ['4193522-1', 'CSS', 'Luzerne, PA', 'Search QC', 'TOS'], ['4193527-1', 'CSS', 'Cambria, PA', 'Typing', 'TOS'],
      ['4193528-1', 'NJ', 'Fulton, GA', 'Search QC', 'PRLP'], ['4193529-1', 'MJ', 'West Haven, CT', 'Typing QC', 'LIEN'],
    ] },
    { why: 'Nobody covers that place or product', n: 0, split: '', fix: 'Widening somebody’s coverage clears the whole group.', rows: [] },
  ]
  const levels = [
    { n: 'Level 1', note: 'Learning. Current owner searches in the counties they have been shown.', products: ['COS'], states: 'PA (Cambria, Luzerne) and GA', members: ['ap', 'pd'] },
    { n: 'Level 2', note: 'Confident on the standard products across the states we work most.', products: ['COS', 'TOS', 'Update', 'PRLP', 'LIEN', '10Y', '20Y'], states: 'PA, GA, CT, KY, TN', members: ['kv', 'rm', 'sr'] },
    { n: 'Level 3', note: 'Everything, including the long searches and the courthouse states.', products: products.map((p) => p.code), states: 'All states', members: ['us', 'sm', 'dn'] },
  ]

  const mails = [
    { ago: 1.5, from: 'Heather Reller · CSS', subj: 'Attached New Order — Update Search — HOLD for effective date to be at or after new DOT/MTG CSSWV-635007', state: 'Ready', files: [['Update Search Order.pdf', '292 KB'], ['CSSWV-635007.Doc1.PDF', '856 KB']], read: [['Client file', 'CSSWV-635007'], ['Property', '1204 Ohio Ave, Dunbar'], ['County', 'Kanawha, WV'], ['Product', 'Update'], ['Instruction', 'Hold for effective date at or after the new DOT/MTG']] },
    { ago: 2.2, from: 'Meadow Backus · CSS', subj: 'FW: Attached new order — Search Package ***PLEASE READ REQUIREMENTS*** CSSSC-638312', state: 'Duplicate', note: 'Already imported 2 minutes earlier as order CSSSC-638312 — this is the forwarded copy.', files: [['Search Package.pdf', '1.1 MB']], read: [['Property', '88 Palmetto Way, Greenville'], ['County', 'Greenville, SC'], ['Product', 'FS+']] },
    { ago: 4, from: 'Priya Kulkarni · MGR', subj: 'Question on 4192254-2', state: 'Matches an order', order: '4192254-2', files: [], read: [['Order', '4192254-2'], ['Asks', 'Can the lien search include the 2019 HELOC?']] },
  ]

  const updates = [
    { k: 'Blocked', who: 'jr', t: 'Luzerne recorder site has been down since 11:00. Three orders waiting on it.', at: '2h ago' },
    { k: 'Handover', who: 'sn', t: 'Left the Cambria chain half-run — deed 4821/663 read, mortgage not yet traced. Notes on the order.', at: '4h ago' },
    { k: 'Decision', who: 'ma', t: 'Agreed with MGR that 40-year searches move to a 48h promise from next month.', at: 'Yesterday' },
  ]

  const leads = [
    { id: 'l1', co: 'Vanderbilt American Title', loc: 'Houston, TX', st: 'Contacted', contact: 'Dana Sterling', email: 'orders@vandytitle.com', days: 88, last: '05/07/2026', deal: 18000, flag: true, notes: 4, contacts: 2 },
    { id: 'l2', co: 'Maverick Title of Texas', loc: 'Dallas, TX', st: 'Interested', contact: 'Sandra Voss', email: 'dst@mavsign.com', days: 36, last: '06/28/2026', deal: 12000, flag: true, notes: 6, contacts: 3 },
    { id: 'l3', co: 'Barrett Chase LLP', loc: 'Philadelphia, PA', st: 'Contacted', contact: 'Heather Spitz', email: 'hspitz@bc-lawfirm.com', days: 11, last: '07/23/2026', deal: 9000, notes: 3, contacts: 1 },
    { id: 'l4', co: 'FNTI', loc: null, st: 'New', contact: null, email: 'vendorteam@fnti.com', days: 18, last: '07/16/2026', deal: null, notes: 1, contacts: 1 },
    { id: 'l5', co: 'Ridgeline Title Services', loc: 'Boise, ID', st: 'Not now', contact: 'Owen Pratt', email: 'opratt@ridgelinetitle.com', days: 58, last: '06/06/2026', deal: 7500, notes: 5, contacts: 2 },
    { id: 'l6', co: 'Cascade Abstract Co', loc: 'Portland, OR', st: 'Lost', contact: 'Priya Raman', email: 'praman@cascadeabstract.com', days: 52, last: '06/12/2026', deal: 15000, notes: 7, contacts: 2, reason: 'Chose a vendor with a Portland office.' },
    { id: 'l7', co: 'Keystone Valley Abstract', loc: 'Harrisburg, PA', st: 'Won', contact: 'Lena Ortiz', email: 'lortiz@kvabstract.com', days: 4, last: '07/30/2026', deal: 11000, notes: 9, contacts: 3 },
    { id: 'l8', co: 'Lakeshore Land Title', loc: 'Cleveland, OH', st: 'New', contact: 'Tom Becker', email: 'tbecker@lakeshoreland.com', days: 0, last: '08/03/2026', deal: 6000, notes: 1, contacts: 1 },
  ]
  const leadNotes = [
    { who: 'hw', kind: 'Call', t: 'Spoke to Dana — they are reviewing vendors in Q3. Wants a sample LIEN report and our turnaround on Harris County.', at: '05/07/2026 11:20 AM ET' },
    { who: 'hw', kind: 'Email', t: 'Sent the sample report and the rate sheet for TX counties.', at: '04/29/2026 3:05 PM ET' },
    { who: 'hw', kind: 'Meeting', t: 'Met at the ALTA regional meeting. Their current vendor misses 1 in 10 deadlines.', at: '04/14/2026 9:40 AM ET' },
    { who: 'hw', kind: 'Note', t: 'Inbound enquiry through the website.', at: '04/10/2026 10:00 AM ET' },
  ]

  const invoices = [
    { id: 'INV-2026-0406', cl: 'MGR', month: 'Aug 2026', orders: 201, amt: 13945.9, paid: 4000, due: '08/31/2026', st: 'Part paid', issued: '08/01/2026', sent: true },
    { id: 'INV-2026-0405', cl: 'MGR', month: 'Jul 2026', orders: 316, amt: 21914.99, paid: 9629.9, due: '07/31/2026', st: 'Overdue', issued: '07/01/2026', sent: true },
    { id: 'INV-2026-0404', cl: 'MGR', month: 'Jun 2026', orders: 273, amt: 18926.58, paid: 18926.58, due: '07/01/2026', st: 'Paid', issued: '06/01/2026', sent: true },
    { id: 'INV-2026-0410', cl: 'CSS', month: 'Jun 2026', orders: 154, amt: 4151.88, paid: 212.6, due: '07/01/2026', st: 'Overdue', issued: '06/01/2026', sent: true },
    { id: 'INV-2026-0412', cl: 'CSS', month: 'Aug 2026', orders: 114, amt: 3059.28, paid: 0, due: '08/31/2026', st: 'Open', issued: '08/01/2026', sent: false },
    { id: 'INV-2026-0417', cl: 'NJ', month: 'Jul 2026', orders: 47, amt: 778.8, paid: 0, due: '07/31/2026', st: 'Overdue', issued: '07/01/2026', sent: true },
    { id: 'INV-2026-0424', cl: 'MJ', month: 'Aug 2026', orders: 3, amt: 149.24, paid: 0, due: '08/16/2026', st: 'Open', issued: '08/01/2026', sent: true },
    { id: 'INV-2026-0430', cl: 'NTC', month: 'Aug 2026', orders: 1, amt: 17.22, paid: 0, due: '08/01/2026', st: 'Overdue', issued: '08/01/2026', sent: true },
    { id: 'Draft · CSS · 2026-08', cl: 'CSS', month: 'Aug 2026', orders: 22, amt: 638.0, paid: 0, due: '—', st: 'Draft', issued: '—', sent: false },
    { id: 'INV-2026-0399', cl: 'MJ', month: 'May 2026', orders: 4, amt: 92.0, paid: 0, credited: 92.0, due: '06/15/2026', st: 'Credited', issued: '05/01/2026', sent: true },
  ]
  const matrixMonths = ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug']
  const matrix = {
    MGR: [14220.1, 16012.44, 15100.2, 18926.58, 21914.99, 13945.9],
    CSS: [2810.0, 3201.5, 2950.0, 4151.88, 4320.4, 3059.28],
    NJ: [420.12, 610.0, 580.4, 640.3, 778.8, 510.4],
    MJ: [190.0, 240.0, 92.0, 182.0, 213.0, 149.24],
    NTC: [27.02, 127.19, 206.59, 76.21, 535.62, 2.44],
  }

  const attendance = [
    { id: 'us', shift: 'US shift', in: '15:34', st: 'In', note: 'since 15:34' },
    { id: 'sm', shift: 'US shift', in: '15:52', st: 'In', note: '22 min late' },
    { id: 'dn', shift: 'US shift', in: '15:29', st: 'In', note: 'since 15:29' },
    { id: 'pd', shift: 'US shift', in: null, st: 'On leave', note: 'Paid leave' },
    { id: 'jr', shift: 'India day', in: '09:27', st: 'Done', note: '8h 58m' },
    { id: 'sn', shift: 'India day', in: null, st: 'On leave', note: 'Casual leave 2–4 Aug' },
    { id: 'sk', shift: 'India day', in: '09:31', st: 'Done', note: '9h 02m' },
    { id: 'pn', shift: 'India day', in: '09:58', st: 'Done', note: '28 min late' },
    { id: 'jb', shift: 'India day', in: null, st: 'Not marked', note: 'Off shift' },
    { id: 'gk', shift: 'Early', in: '06:24', st: 'Done', note: '9h 06m' },
    { id: 'nb', shift: 'Early', in: '06:41', st: 'Missing punch', note: 'No check-out recorded' },
  ]
  const approvals = [
    { kind: 'Correction', who: 'nb', day: 'Mon 3 Aug', what: 'System recorded: No check-out recorded. They say: Worked 06:30 to 15:30 IST.' },
    { kind: 'Overtime', who: 'kv', day: 'Wed 29 Jul', what: '2h 00m — Covered for Prasad while he was on leave.' },
    { kind: 'Overtime', who: 'sk', day: 'Fri 31 Jul', what: '45m — Finished the MGR 40Y batch.', own: true },
    { kind: 'Shift swap', who: 'us', day: 'Fri 7 Aug', what: 'Sathya Moorthy has agreed to cover. It needs you because it changes who is covering that day.' },
  ]
  const lateLogins = [
    ['08/03/2026', 'sm', '15:30', '15:52', '22 min', 'Bus was late'],
    ['08/03/2026', 'pn', '09:30', '09:58', '28 min', null],
    ['07/31/2026', 'pn', '09:30', '09:46', '16 min', 'Power cut at home'],
    ['07/30/2026', 'dk', '09:30', '09:44', '14 min', null],
    ['07/28/2026', 'pn', '09:30', '09:51', '21 min', null],
  ]

  const leave = [
    { who: 'ap', type: 'Paid leave', dates: '21 Aug → 23 Aug', days: 3, st: 'Waiting', reason: 'Family function', note: 'Search down to 6 of 8 · with Uma Sankar' },
    { who: 'ln', type: 'Sick leave', dates: '21 Aug', days: 1, st: 'Waiting', reason: 'Medical check-up', note: '' },
    { who: 'pn', type: 'Paid leave', dates: '18 Aug → 20 Aug', days: 3, st: 'Waiting', reason: 'Travel home', note: '2 days notice short of the 3-day rule' },
    { who: 'us', type: 'Paid leave', dates: '21 Aug → 23 Aug', days: 3, st: 'Approved', reason: 'Wedding in the family', by: 'Harry Whitfield' },
    { who: 'sk', type: 'Casual leave', dates: '12 Aug → 13 Aug', days: 2, st: 'Approved', reason: 'Personal', by: 'Harry Whitfield' },
    { who: 'sn', type: 'Casual leave', dates: '2 Aug → 4 Aug', days: 3, st: 'Approved', reason: 'Medical appointment', by: 'Ashok S' },
    { who: 'ap', type: 'Compensatory off', dates: '27 Jun → 28 Jun', days: 2, st: 'Declined', reason: 'Rest after month end', by: 'Ashok S' },
  ]
  const balances = [
    { t: 'Paid leave', left: 7, taken: 8, pending: 3, earned: 18 },
    { t: 'Casual leave', left: 6, taken: 2, pending: 0, earned: 8 },
    { t: 'Sick leave', left: 8, taken: 0, pending: 0, earned: 8 },
    { t: 'Compensatory off', left: 2, taken: 1, pending: 0, earned: 3 },
  ]

  const payroll = {
    month: 'Jul 2026', state: 'Draft', people: 28, gross: 876010, ded: 72482, pf: 45094, esi: 151, pt: 5600, tds: 5637, loans: 16000, reimb: 2240, net: 805768,
    employer: { pf: 45640, esi: 655, grat: 22801, total: 945106 },
    months: [['Mar 2026', 'Paid'], ['Apr 2026', 'Paid'], ['May 2026', 'Paid'], ['Jun 2026', 'Approved'], ['Jul 2026', 'Draft']],
    checks: [
      ['Vikki Sankar', '3 unpaid days', 'Payslip'], ['Suresh R', '2 unpaid days', 'Payslip'], ['Neil Barrow', 'Leaving 12 Aug 2026 — settle full and final', 'Leavers'],
    ],
  }
  const payslips = [
    { id: 'us', gross: 25952, ded: 1900, net: 24052, lop: 0 },
    { id: 'sm', gross: 31240, ded: 2100, net: 29140, lop: 0 },
    { id: 'jr', gross: 40329, ded: 2000, net: 38329, lop: 0 },
    { id: 'sk', gross: 57164, ded: 2000, net: 55164, lop: 0 },
    { id: 'vs', gross: 24018, ded: 1773, net: 22245, lop: 3 },
    { id: 'rm', gross: 22786, ded: 7693, net: 15093, lop: 1 },
    { id: 'md', gross: 33410, ded: 8000, net: 25410, lop: 0 },
    { id: 'nb', gross: 19870, ded: 6060, net: 13810, lop: 1 },
    { id: 'gk', gross: 28650, ded: 2000, net: 26650, lop: 0 },
    { id: 'hw', gross: 109051, ded: 7637, net: 101414, lop: 0 },
  ]
  const loans = [
    { id: 'L1', who: 'rm', kind: 'Staff loan', why: 'Home repairs', amt: 60000, emi: 6000, bal: 30000, st: 'Active', next: 'Aug 2026' },
    { id: 'L2', who: 'nb', kind: 'Staff loan', why: 'Medical expenses', amt: 24000, emi: 4000, bal: 8000, st: 'Active', next: 'Full and final' },
    { id: 'L3', who: 'md', kind: 'Staff loan', why: 'Two-wheeler', amt: 36000, emi: 6000, bal: 12000, st: 'Active', next: 'Aug 2026' },
    { id: 'L4', who: 'sm', kind: 'Salary advance', why: 'Festival', amt: 12000, emi: 12000, bal: 12000, st: 'Active', next: 'Aug 2026' },
    { id: 'L5', who: 'dn', kind: 'Staff loan', why: 'Travel', amt: 40000, emi: 5000, bal: 20000, st: 'Paused', next: '—' },
    { id: 'L8', who: 'sr', kind: 'Staff loan', why: 'Medical expenses', amt: 50000, emi: 5000, bal: 50000, st: 'Requested', next: '—', asked: '07/28/2026' },
    { id: 'L9', who: 'ap', kind: 'Salary advance', why: 'Festival', amt: 10000, emi: 10000, bal: 10000, st: 'Requested', next: '—', asked: '08/01/2026' },
    { id: 'L6', who: 'vs', kind: 'Staff loan', why: 'Education', amt: 25000, emi: 5000, bal: 0, st: 'Closed', next: '—' },
    { id: 'L10', who: 'us', kind: 'Staff loan', why: 'Laptop', amt: 30000, emi: 3000, bal: 18000, st: 'Active', next: 'Aug 2026' },
  ]
  const petty = [
    ['07/03/2026', 'Opening float', 'hw', 25000, 0, 'Bank transfer'],
    ['07/07/2026', 'County copy fees — Cambria', 'us', 0, 1240, 'CM-8841'],
    ['07/10/2026', 'Courier to client — MGR', 'nb', 0, 420, 'BD-2210'],
    ['07/14/2026', 'Office water and tea', 'gk', 0, 1850, null],
    ['07/17/2026', 'Notary stamp paper', 'us', 0, 900, 'ST-4417'],
    ['07/20/2026', 'Top-up', 'hw', 10000, 0, 'Bank transfer'],
    ['07/23/2026', 'Printer cartridge', 'gk', 0, 3200, 'INV-9021'],
    ['07/27/2026', 'Local travel — sub-registrar', 'dn', 0, 560, null],
    ['07/31/2026', 'County copy fees — Luzerne', 'kv', 0, 1180, 'CM-8902'],
  ]
  const openings = [
    { id: 'J1', t: 'Title searcher — PA and NJ', dept: 'Search', seats: 3, by: 'Ashok S', opened: '07/10/2026', why: 'Volume from MGR has grown faster than Search can absorb; this is the department the reports keep flagging.' },
    { id: 'J2', t: 'Typist — LIEN and Update', dept: 'Typing', seats: 2, by: 'Ashok S', opened: '07/14/2026', why: 'Cover for two people who moved to QC.' },
    { id: 'J3', t: 'Search QC reviewer', dept: 'Search QC', seats: 1, by: 'Harry Whitfield', opened: '07/20/2026', why: 'Search QC is a single point of failure with two people on it.' },
  ]
  const candidates = [
    { n: 'Vikram Kulkarni', job: 'J1', exp: '7 yrs · Naukri', st: 'Applied' },
    { n: 'Karthik Raghavan', job: 'J3', exp: '2 yrs · Referral', st: 'Screened' },
    { n: 'Meena Joshi', job: 'J1', exp: '3 yrs · LinkedIn', st: 'Screened' },
    { n: 'Lakshmi Kulkarni', job: 'J2', exp: '2 yrs · Walk-in', st: 'Interview' },
    { n: 'Deepa Iyer', job: 'J1', exp: '4 yrs · Referral', st: 'Offer', note: 'Strong on PA chain of title' },
    { n: 'Ravi Naidu', job: 'J1', exp: '1 yr · Naukri', st: 'Offer', note: 'Wants a 20% raise on current' },
    { n: 'Anitha Shetty', job: 'J2', exp: '3 yrs · Referral', st: 'Verification' },
    { n: 'Deepa Shetty', job: 'J3', exp: '5 yrs · LinkedIn', st: 'Verification' },
    { n: 'Rohit Menon', job: 'J2', exp: '2 yrs · Referral', st: 'Joined' },
  ]

  const L = (s, err, since) => ({ s, err, since })
  const counties = [
    { n: 'Cambria', st: 'PA', from: 1994, links: { Recorder: L('ok'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('none') } },
    { n: 'Luzerne', st: 'PA', from: 1990, links: { Recorder: L('ok'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('ok') } },
    { n: 'Allegheny', st: 'PA', from: 1994, links: { Recorder: L('broken', '404 — page no longer exists', 5), Assessor: L('ok'), Judgment: L('ok'), Tax: L('slow', 'Took 14s to respond', 2) } },
    { n: 'McIntosh', st: 'GA', from: null, links: { Recorder: L('none'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('ok') } },
    { n: 'Fulton', st: 'GA', from: 1999, links: { Recorder: L('ok'), Assessor: L('moved', 'Redirects to fultoncountyga.gov/assessor', 2), Judgment: L('ok'), Tax: L('ok') } },
    { n: 'Boyd', st: 'KY', from: 1994, links: { Recorder: L('ok'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('ok') } },
    { n: 'Shelby', st: 'TN', from: 1988, links: { Recorder: L('ok'), Assessor: L('ok'), Judgment: L('auth', 'Now asks for a login', 8), Tax: L('ok') } },
    { n: 'Williamson', st: 'TN', from: 1996, links: { Recorder: L('ok'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('ok') } },
    { n: 'West Haven', st: 'CT', from: 1997, links: { Recorder: L('ok'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('unchecked') } },
    { n: 'Killingworth', st: 'CT', from: 2001, links: { Recorder: L('ok'), Assessor: L('broken', 'Connection timed out', 11), Judgment: L('ok'), Tax: L('ok') } },
    { n: 'Palmer', st: 'AK', from: null, links: { Recorder: L('none'), Assessor: L('ok'), Judgment: L('ok'), Tax: L('none') } },
  ]
  const linkStates = {
    ok: ['Working', 'success'], slow: ['Slow', 'warning'], moved: ['Moved', 'warning'], auth: ['Login required', 'warning'],
    broken: ['Not working', 'danger'], none: ['No link on file', 'neutral'], unchecked: ['Never checked', 'neutral'],
  }

  const delivered14 = [['07/21', 7, 0], ['07/22', 11, 2], ['07/23', 6, 0], ['07/24', 10, 1], ['07/25', 6, 1], ['07/26', 10, 1], ['07/27', 7, 1], ['07/28', 11, 1], ['07/29', 10, 3], ['07/30', 12, 1], ['07/31', 7, 1], ['08/01', 7, 0], ['08/02', 5, 0], ['08/03', 9, 0]]
  const stageTime = [['Search', 10.7, 10.8], ['Search QC', 1.7, 2.4], ['Typing', 4.4, 5.4], ['Typing QC', 1.5, 2.2], ['RTS', 0.5, 0.9]]
  const byClient30 = [['MGR', 133, 11], ['CSS', 54, 6], ['NTC', 27, 3], ['NJ', 24, 4], ['MJ', 14, 1]]
  const qcWeeks = [4.81, 4.86, 4.9, 4.88, 4.93, 4.95, 4.94, 4.96]
  const defects = [['Legal description truncated at the metes call', 7], ['Open 2019 mortgage not reported', 6], ['County name omitted from the property address', 5], ['Money written without cents', 4]]
  const moneyMonths = [['Mar 2026', 5, 349, 17667.24, 17667.24], ['Apr 2026', 5, 398, 20191.13, 20191.13], ['May 2026', 5, 373, 18929.19, 18926.84], ['Jun 2026', 5, 473, 23976.97, 19466.5], ['Jul 2026', 5, 548, 27762.81, 9629.9], ['Aug 2026', 5, 349, 17667.26, 0]]

  const notifications = [
    { tone: 'danger', icon: 'link', t: '5 county links not working', d: 'Allegheny, Fulton, Shelby and others — found by the check 2 days ago', href: '#/linkcheck' },
    { tone: 'danger', icon: 'alert', t: '2 orders past due', d: 'The client is already owed an explanation', href: '#/orders?pill=late' },
    { tone: 'warning', icon: 'target', t: '3 leads need following up', d: 'Flagged, or gone quiet on their own', href: '#/leads?pill=follow', cap: 'pricing' },
    { tone: 'warning', icon: 'users', t: 'Doc Req has nobody available', d: 'Any order needing that stage has nowhere to go', href: '#/company?tab=departments', cap: 'people' },
    { tone: 'info', icon: 'shield', t: 'Unusual sign-in', d: 'New browser in Hyderabad · 2h ago', href: '#/security' },
  ]
  const devices = [
    ['Chrome on Windows', 'Password', 'This device', '103.21.58.4', '08/03/2026 09:02 IST', '17:30 IST', 'Until the browser closes'],
    ['Safari on iPhone', 'Password + passkey', 'Locked, idle', '49.204.11.7', '08/03/2026 07:40 IST', '12:15 IST', 'Until 08/05/2026'],
    ['Firefox on Ubuntu', 'Password + authenticator', 'Active', 'Unknown', '08/02/2026 18:10 IST', '08/03/2026 16:58 IST', 'Until 08/03/2026'],
  ]
  const history = [
    ['08/03/2026 09:02', 'Signed in', 'success', 'Chrome on Windows', '103.21.58.4'],
    ['08/03/2026 09:01', 'Verification accepted', 'success', 'Chrome on Windows', '103.21.58.4'],
    ['08/03/2026 09:00', 'Sign-in code emailed', 'neutral', 'Chrome on Windows', '103.21.58.4'],
    ['08/02/2026 22:14', 'Wrong password', 'danger', 'Unknown browser', '157.48.2.90'],
    ['08/02/2026 18:10', 'Session ended — a sixth sign-in replaced it', 'warning', 'Edge on Windows', '103.21.58.4'],
  ]
  const integrations = [
    ['mail', 'Gmail / Outlook', 'Watch a mailbox and turn incoming orders into drafts.', 'Configure', true],
    ['layers', 'Titleflow marketplace', 'Take orders from the Titleflow network straight into this workspace, and deliver back without re-keying.', 'Connect'],
    ['dollar', 'QuickBooks', 'Push invoices and payments into your ledger.', 'Connect'],
    ['zap', 'Zapier', 'Triggers on order created, delivered and past due.', 'Connect'],
    ['message', 'Slack', 'Past-due and delivery notices into a channel.', 'Connect'],
    ['key', 'County portal credentials', 'Store per-county logins so searchers do not keep their own list.', 'Set up'],
  ]
  const promiseRules = [['MGR', 'LIEN', 24], ['MGR', 'PRLP', 24], ['MGR', 'Update', 24], ['CSS', 'PRLP', 24], ['CSS', 'TOS', 24], ['CSS', 'COS', 48], ['NJ', 'COS', 24], ['Any client', 'Any product', 24]]

  return {
    NOW, H, company, workspaces, caps, personas, statuses, stages, stageOrder, departments, staff, shifts, clients, products, orders, stats, hourly,
    rules, exceptions, levels, mails, updates, leads, leadNotes, invoices, matrixMonths, matrix, attendance, approvals, lateLogins, leave, balances,
    payroll, payslips, loans, petty, openings, candidates, counties, linkStates, delivered14, stageTime, byClient30, qcWeeks, defects, moneyMonths,
    notifications, devices, history, integrations, promiseRules,
  }
})()
