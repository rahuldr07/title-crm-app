import { orderById } from '@/domain/orders/orders'
import type { Instruction, Reading, Source, WireDraft } from './intake.api'

const REVISED = '4192345-1'
const KEPT = '4192254-2'

const on = (document: string, page: number, line: number, quote: string, exact = true): Source => ({
  document,
  page,
  box: exact ? [0.08, Math.round((0.08 + 0.05 * line) * 1000) / 1000, 0.92, Math.round((0.115 + 0.05 * line) * 1000) / 1000] : null,
  line: null,
  quote,
})

const mailLine = (line: number | null, quote: string): Source => ({ document: 'email', page: null, box: null, line, quote })

const read = (source: Source | null, by: Reading['by'] = 'rules', state: Reading['state'] = 'read', options: Reading['options'] = []): Reading => ({ state, source, options, by })

const place = (source: Source, by: Reading['by'] = 'rules'): Record<string, Reading> =>
  Object.fromEntries(['property_street', 'property_city', 'property_state', 'property_zip'].map((k) => [k, read(source, by)]))

const told = (text: string, source: Source | null, stages: string[], onlyInEmail = false): Instruction => ({ text, source, only_in_email: onlyInEmail, stages })

interface Mail {
  minutes: number
  from: string
  name: string
  subject: string
  files: [string, string, number][]
  mail?: string
}

const BLANK: Omit<WireDraft, 'id' | 'created_at' | 'message'> = {
  status: 'needs_review',
  client_id: null,
  client_file_number: null,
  product_id: null,
  tier: 'standard',
  property_street: null,
  property_city: null,
  property_state: null,
  property_zip: null,
  county_id: null,
  buyers: [],
  sellers: [],
  evidence: {},
  missing: [],
  corrected: [],
  duplicate_of_order_number: null,
  order_number: null,
  dismiss_reason: null,
  parcel_number: null,
  legal_description: null,
  lender: null,
  former_names: [],
  instructions: [],
  readings: {},
  reading: 'done',
  changes: [],
  applied: false,
  duplicate_of_order_status: null,
  duplicate_of_order_version: null,
  duplicate_of_order_created_at: null,
  problem: null,
  kind: 'new_order',
  position: 0,
  orders_in_mail: 1,
  automatic: false,
  reasons: null,
  decided_at: null,
}

function draft(at: Date, id: string, m: Mail, over: Partial<WireDraft>): WireDraft {
  const received = new Date(at.getTime() - m.minutes * 60_000).toISOString()
  return {
    ...BLANK,
    id,
    created_at: received,
    message: {
      id: m.mail ?? `${id}-mail`,
      received_at: received,
      from_address: m.from,
      from_name: m.name,
      to_address: 'orders@intake.example',
      subject: m.subject,
      attachments: m.files.map(([fid, filename, size]) => ({ id: fid, filename, content_type: 'application/pdf', size })),
      attachments_dropped: 0,
    },
    ...over,
  }
}

const LEGAL = 'Lot 14, Block C, Oakmont Section 2, Plat Book 7, Page 112'

function clean(at: Date): WireDraft {
  const f = 'seed-hw-0981-form'
  return draft(at, 'seed-hw-0981', { minutes: 80, from: 'orders@halewhitlock.example', name: 'J. Sample', subject: 'New title order HW-26-0981 (RUSH)', files: [[f, 'Order_HW-26-0981.pdf', 188_416]] }, {
    status: 'ready',
    client_id: 'Hale & Whitlock LLP',
    client_file_number: 'HW-26-0981',
    product_id: 'FS+',
    tier: 'rush',
    property_street: '1204 Oak Lane',
    property_city: 'Wilmington',
    property_state: 'DE',
    property_zip: '19803',
    county_id: 'New Castle, DE',
    parcel_number: '07-032.20-118',
    sellers: ['Robert T. Hale', 'Linda M. Hale'],
    buyers: ['Anita Desai'],
    lender: 'First Sample Bank',
    legal_description: LEGAL,
    former_names: ['Linda M. Brennan'],
    instructions: [
      told('Include judgments and liens against both sellers.', on(f, 2, 3, '1. Include judgments and liens against both sellers.'), ['search', 'qc']),
      told('Linda M. Hale was formerly Linda M. Brennan. Search both names.', on(f, 2, 4, '2. Linda M. Hale formerly known as Linda M. Brennan. Search both names.'), ['search', 'typing', 'qc']),
      told('Send the report to closing@halewhitlock.example as well.', mailLine(2, 'Kindly copy closing@halewhitlock.example when you send the report.'), ['typing', 'qc'], true),
    ],
    readings: {
      client_id: read(mailLine(null, 'orders@halewhitlock.example')),
      client_file_number: read(on(f, 1, 3, 'Our file no. HW-26-0981')),
      product_id: read(on(f, 1, 5, 'Search type ☒ Full Search (60 yr) ☐ Two Owner ☐ Current Owner')),
      tier: read(on(f, 1, 6, 'Turnaround ☒ RUSH 24 hrs ☐ Standard')),
      ...place(on(f, 1, 8, 'Address 1204 Oak Lane, Wilmington, DE 19803')),
      county_id: read(on(f, 1, 9, 'County New Castle')),
      parcel_number: read(on(f, 1, 10, 'Parcel / Tax ID 07-032.20-118')),
      sellers: read(on(f, 1, 12, 'Owner / Seller Robert T. Hale and Linda M. Hale')),
      buyers: read(on(f, 1, 13, 'Buyer / Borrower Anita Desai')),
      lender: read(on(f, 1, 14, 'Lender First Sample Bank')),
      legal_description: read(on(f, 2, 1, LEGAL)),
    },
  })
}

function conflict(at: Date): WireDraft {
  const f = 'seed-bw-11852-form'
  const deed = 'seed-bw-11852-deed'
  return draft(at, 'seed-bw-11852', { minutes: 52, from: 'desk@bluewatertitle.example', name: 'R. Sample', subject: 'Order BW-11852, Marsh Creek Rd', files: [[f, 'BW-11852_order.pdf', 141_312], [deed, 'Prior_deed_1998.pdf', 402_653]] }, {
    client_id: 'Bluewater Title Agency',
    client_file_number: 'BW-11852',
    property_street: '88 Marsh Creek Road',
    property_city: 'Dover',
    property_state: 'DE',
    property_zip: '19901',
    county_id: 'Kent, DE',
    sellers: ['Estate of Walter P. Nunn'],
    buyers: ['Priya Malhotra', 'Dev Malhotra'],
    missing: ['product_id'],
    instructions: [told('The owner died in March. Check for an estate or probate filing.', mailLine(2, 'Mr. Nunn passed away in March, so please check for an estate or probate filing.'), ['search'], true)],
    readings: {
      client_id: read(mailLine(null, 'desk@bluewatertitle.example')),
      client_file_number: read(on(f, 1, 3, 'File # BW-11852')),
      product_id: read(on(f, 1, 4, 'Product ☐ Full Search ☐ Two Owner ☒ Current Owner'), 'rules', 'conflict', [
        { value: 'COS', from: 'form', source: on(f, 1, 4, 'Product ☐ Full Search ☐ Two Owner ☒ Current Owner') },
        { value: 'TOS', from: 'email', source: mailLine(1, 'Please run a Two Owner search on the attached.') },
      ]),
      tier: read(on(f, 1, 5, 'Needed by Wed 08/05')),
      ...place(on(f, 1, 7, 'Street 88 Marsh Creek Road, Dover, DE 19901')),
      county_id: read(on(f, 1, 8, 'County Kent')),
      parcel_number: read(null, 'rules', 'missing', [{ value: 'ED-05-077.00-01-12.00', from: 'other', source: on(deed, 1, 3, 'Tax Parcel No. ED-05-077.00-01-12.00') }]),
      sellers: read(on(f, 1, 11, 'Seller Estate of Walter P. Nunn')),
      buyers: read(on(f, 1, 12, 'Buyer Priya Malhotra and Dev Malhotra')),
    },
  })
}

function fax(at: Date): WireDraft {
  const f = 'seed-ks-7714-form'
  const page = (quote: string) => on(f, 1, 0, quote, false)
  return draft(at, 'seed-ks-7714', { minutes: 27, from: 'fax@kesslerabstract.example', name: 'Kessler Abstract Co.', subject: 'Fax: search request (1 page)', files: [[f, 'fax_0548.pdf', 96_256]] }, {
    client_id: 'Kessler Abstract Co.',
    client_file_number: 'KS-7714',
    reasons: ['dmarc'],
    product_id: 'TOS',
    property_street: '415 Quarry St',
    property_city: 'Easton',
    property_state: 'PA',
    property_zip: '18042',
    county_id: 'Northampton, PA',
    sellers: ["Margaret O'Donnel"],
    instructions: [told('Please call if taxes are delinquent.', page('Pls call if taxes are delinquent. K.'), ['search'])],
    readings: {
      client_id: read(mailLine(null, 'fax@kesslerabstract.example')),
      client_file_number: read(page('Ref no. KS-7714'), 'claude', 'unsure'),
      product_id: read(page('Type Two Owner [X] Full [ ]'), 'claude'),
      tier: read(page('Need by 08/06'), 'claude'),
      ...place(page('Premises 415 Quarry St, Easton, PA 18042'), 'claude'),
      county_id: read(page('County Northampton'), 'claude'),
      parcel_number: read(null, 'rules', 'unreadable'),
      sellers: read(page("Owner Margaret O'Donnel"), 'claude', 'unsure'),
    },
  })
}

function revision(at: Date): WireDraft {
  const f = 'seed-mgr-2345-form'
  const like = orderById(REVISED)
  return draft(at, 'seed-mgr-2345', { minutes: 1, from: 'orders@example.com', name: 'M. Sample', subject: 'REVISED order, 12 Roast Meat Hill Rd', files: [[f, 'Order_12_Roast_Meat_Hill_rev.pdf', 176_128]] }, {
    client_id: 'MGR',
    product_id: 'PRLP',
    property_street: '12 Roast Meat Hill Rd',
    property_city: 'Killingworth',
    property_state: 'CT',
    county_id: 'Killingworth, CT',
    parcel_number: 'KILL-12-0045',
    buyers: ['Anita R. Desai-Kapoor'],
    duplicate_of_order_number: REVISED,
    duplicate_of_order_status: like?.stt ?? null,
    duplicate_of_order_version: like ? 0 : null,
    duplicate_of_order_created_at: like?.recv.toISOString() ?? null,
    changes: like ? [{ field: 'buyers', order: null, draft: 'Anita R. Desai-Kapoor' }] : [],
    readings: {
      client_id: read(mailLine(null, 'orders@example.com')),
      product_id: read(on(f, 1, 3, 'Search type ☒ Legal & Vesting ☐ Lien Search')),
      tier: read(on(f, 1, 4, 'Turnaround ☐ RUSH ☒ Standard')),
      ...Object.fromEntries(['property_street', 'property_city', 'property_state'].map((k) => [k, read(on(f, 1, 6, 'Address 12 Roast Meat Hill Rd, Killingworth, CT'))])),
      county_id: read(on(f, 1, 7, 'County Killingworth')),
      parcel_number: read(on(f, 1, 8, 'Parcel / Tax ID KILL-12-0045')),
      buyers: read(on(f, 1, 10, 'Buyer / Borrower Anita R. Desai-Kapoor')),
    },
  })
}

function kept(at: Date): WireDraft {
  const f = 'seed-mgr-2254-form'
  const legal = 'Lot 7, Sara Lane Plan, Deed Book 1402, Page 88'
  return draft(at, 'seed-mgr-2254', { minutes: 1800, from: 'orders@example.com', name: 'M. Sample', subject: 'New order, 118 Sara Ln, Johnstown', files: [[f, 'MGR_order_4192254.pdf', 152_576]] }, {
    status: 'created',
    order_number: KEPT,
    client_id: 'MGR',
    client_file_number: 'MGR-4192254',
    product_id: 'LIEN',
    property_street: '118 Sara Ln',
    property_city: 'Johnstown',
    property_state: 'PA',
    county_id: 'Cambria, PA',
    parcel_number: '23-014-118.000',
    sellers: ['Dana R. Sample'],
    buyers: ['Lee Example'],
    lender: 'First Sample Bank',
    legal_description: legal,
    instructions: [told('Search judgments and liens against the owner.', on(f, 2, 3, '1. Search judgments and liens against the owner.'), ['search', 'qc'])],
    readings: {
      client_id: read(mailLine(null, 'orders@example.com')),
      client_file_number: read(on(f, 1, 3, 'Our file no. MGR-4192254')),
      product_id: read(on(f, 1, 4, 'Search type ☒ Lien Search ☐ Legal & Vesting')),
      tier: read(on(f, 1, 5, 'Turnaround ☐ RUSH ☒ Standard')),
      ...Object.fromEntries(['property_street', 'property_city', 'property_state'].map((k) => [k, read(on(f, 1, 7, 'Address 118 Sara Ln, Johnstown, PA'))])),
      county_id: read(on(f, 1, 8, 'County Cambria')),
      parcel_number: read(on(f, 1, 9, 'Parcel / Tax ID 23-014-118.000')),
      sellers: read(on(f, 1, 11, 'Owner / Seller Dana R. Sample')),
      buyers: read(on(f, 1, 12, 'Buyer / Borrower Lee Example')),
      lender: read(on(f, 1, 13, 'Lender First Sample Bank')),
      legal_description: read(on(f, 2, 1, legal)),
    },
  })
}

function large(at: Date): WireDraft {
  return draft(at, 'seed-lg-0033', { minutes: 14, from: 'closings@harborlight.example', name: 'T. Sample', subject: 'Closing package, 9 Pier Rd (scanned set)', files: [] }, {
    problem: 'too_large',
    reasons: ['client'],
    missing: ['product_id', 'property_street', 'property_city', 'property_state'],
  })
}

function batch(at: Date): WireDraft[] {
  const f = 'seed-bt-0412-form'
  const mail = { minutes: 65, from: 'orders@example.com', name: 'M. Sample', subject: 'Two orders: 31 Birch Ct and 77 Elm St', files: [[f, 'MGR_orders_0412.pdf', 212_992]] as [string, string, number][], mail: 'seed-bt-0412-mail' }
  const order = (n: 1 | 2, street: string, zip: string, file: string, parcel: string, seller: string, buyer: string, state: Reading['state'] = 'read') =>
    draft(at, `seed-bt-0412-${n}`, mail, {
      status: state === 'read' ? 'ready' : 'needs_review',
      client_id: 'MGR',
      client_file_number: file,
      product_id: 'LIEN',
      property_street: street,
      property_city: 'Johnstown',
      property_state: 'PA',
      property_zip: zip,
      county_id: 'Cambria, PA',
      parcel_number: parcel,
      sellers: [seller],
      buyers: [buyer],
      position: n - 1,
      orders_in_mail: 2,
      readings: {
        client_id: read(mailLine(null, 'orders@example.com')),
        client_file_number: read(on(f, n, 3, `Our file no. ${file}`), 'claude', state),
        product_id: read(on(f, n, 4, 'Search type ☒ Lien Search ☐ Legal & Vesting'), 'claude'),
        tier: read(on(f, n, 5, 'Turnaround ☐ RUSH ☒ Standard'), 'claude'),
        ...place(on(f, n, 7, `Address ${street}, Johnstown, PA ${zip}`), 'claude'),
        county_id: read(on(f, n, 8, 'County Cambria'), 'claude'),
        parcel_number: read(on(f, n, 9, `Parcel / Tax ID ${parcel}`), 'claude'),
        sellers: read(on(f, n, 11, `Owner / Seller ${seller}`), 'claude'),
        buyers: read(on(f, n, 12, `Buyer / Borrower ${buyer}`), 'claude'),
      },
    })
  return [order(1, '31 Birch Ct', '15905', 'MGR-0412-A', '23-021-031.000', 'Pat J. Sample', 'Kim Example'), order(2, '77 Elm St', '15906', 'MGR-0412-B', '23-022-077.000', 'Jo K. Sample', 'Sam Example', 'unsure')]
}

function question(at: Date): WireDraft {
  return draft(at, 'seed-q-0415', { minutes: 8, from: 'orders@example.com', name: 'M. Sample', subject: `Question about order ${KEPT}`, files: [] }, {
    client_id: 'MGR',
    kind: 'question',
    missing: ['product_id', 'property_street', 'property_city', 'property_state'],
    readings: { client_id: read(mailLine(null, 'orders@example.com')) },
  })
}

export const seedDrafts = (at: Date): WireDraft[] => [clean(at), conflict(at), fax(at), ...batch(at), revision(at), question(at), kept(at), large(at)]
