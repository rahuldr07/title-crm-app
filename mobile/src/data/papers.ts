import { makePdf, type PdfLine } from './pdf'
import type { DocFile, DraftDetail, Order } from './types'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const place = (o: { property_street: string | null; property_city: string | null; property_state: string | null; property_zip: string | null }) =>
  [o.property_street, [o.property_city, o.property_state].filter(Boolean).join(', '), o.property_zip].filter(Boolean).join(', ') || 'Not given'

export function orderFiles(o: Order): DocFile[] {
  const base = { content_type: 'application/pdf' }
  return [
    { ...base, id: `doc-${o.id}-form`, filename: 'Order form.pdf', size: 184_320, role: 'form', page_count: 2 },
    { ...base, id: `doc-${o.id}-policy`, filename: 'Prior policy.pdf', size: 412_160, role: 'other', page_count: 3 },
    { ...base, id: `doc-${o.id}-tax`, filename: 'Tax certificate.pdf', size: 96_256, role: 'file', page_count: 1 },
  ]
}

function formPages(p: { number: string; client: string; file: string; product: string; tier: string; address: string; buyers: string[]; sellers: string[]; received: string; due: string; notes: string }): PdfLine[][] {
  return [
    [
      { t: p.client, size: 9, grey: true },
      { t: 'Title Search Order Form', size: 22, bold: true, gap: 8 },
      { t: `Received ${p.received}`, grey: true },
      { band: 'Order' },
      { k: 'Order number', v: p.number },
      { k: 'Client file number', v: p.file },
      { k: 'Product', v: p.product },
      { k: 'Turnaround', v: p.tier },
      { k: 'Due', v: p.due },
      { band: 'Property' },
      { k: 'Address', v: p.address },
      { k: 'Parcel number', v: 'To be confirmed from the county' },
      { band: 'Parties' },
      { k: 'Buyers', v: p.buyers.join(', ') || 'Not given' },
      { k: 'Sellers', v: p.sellers.join(', ') || 'Not given' },
      { band: 'Instructions' },
      { t: p.notes },
      { t: 'Search back 30 years or to the last arms-length transfer, whichever is longer.' },
      { t: 'Include open mortgages, judgments, liens and the current tax status.' },
    ],
    [
      { t: 'Title Search Order Form', size: 14, bold: true },
      { t: p.number, grey: true },
      { band: 'Delivery' },
      { k: 'Send report to', v: `${p.client} title desk` },
      { k: 'Format', v: 'PDF with typed abstract and copies' },
      { k: 'Invoice to', v: p.client },
      { rule: true },
      { t: 'Ordered by', bold: true },
      { t: 'Closing coordinator', grey: true },
      { rule: true },
      { t: 'By placing this order the client asks for a title search on the property above.', size: 9, grey: true },
    ],
  ]
}

function policyPages(number: string, address: string, owner: string): PdfLine[][] {
  return [
    [
      { t: 'Owner policy of title insurance', size: 9, grey: true },
      { t: 'Prior Policy', size: 22, bold: true, gap: 8 },
      { t: `Copy attached to order ${number}`, grey: true },
      { band: 'Schedule A' },
      { k: 'Policy number', v: 'OP-2014-0088213' },
      { k: 'Policy date', v: 'Jun 12, 2014' },
      { k: 'Amount of insurance', v: '$318,000.00' },
      { k: 'Insured', v: owner },
      { k: 'Estate', v: 'Fee simple' },
      { k: 'Land', v: address },
    ],
    [
      { t: 'Schedule B, part I', size: 14, bold: true },
      { t: 'Exceptions from coverage', grey: true },
      { rule: true },
      { t: '1. Rights or claims of parties in possession not shown by the public records.' },
      { t: '2. Easements or claims of easements not shown by the public records.' },
      { t: '3. Taxes for the year 2014 and later years, not yet due and payable.' },
      { t: '4. Utility easement recorded in Book 2211, Page 140.' },
      { t: '5. Restrictive covenants recorded in Book 1876, Page 32.' },
    ],
    [
      { t: 'Conditions', size: 14, bold: true },
      { rule: true },
      { t: 'This copy is for reference in the new search only.', grey: true },
      { t: 'The prior policy gives a starting point; the search still covers every later record.', grey: true },
    ],
  ]
}

function taxPages(number: string, address: string): PdfLine[][] {
  return [
    [
      { t: 'County treasurer', size: 9, grey: true },
      { t: 'Tax Certificate', size: 22, bold: true, gap: 8 },
      { t: `For order ${number}`, grey: true },
      { band: 'Parcel' },
      { k: 'Property', v: address },
      { k: 'Tax year', v: '2026' },
      { k: 'Assessed value', v: '$264,500.00' },
      { band: 'Status' },
      { k: 'First half', v: 'Paid' },
      { k: 'Second half', v: 'Due Feb 28, 2027' },
      { k: 'Delinquent', v: 'None' },
    ],
  ]
}

function genericPages(name: string, from: string, subject: string): PdfLine[][] {
  return [
    [
      { t: from, size: 9, grey: true },
      { t: name.replace(/\.pdf$/i, ''), size: 22, bold: true, gap: 8 },
      { t: subject, grey: true },
      { rule: true },
      { t: 'Scanned copy sent with the order email.' },
      { t: 'The reader picks out the property, parties and instructions from this file.', grey: true },
    ],
  ]
}

export function orderPaper(o: Order, kind: string, buyers: string[], sellers: string[]): string {
  const address = place(o)
  const footer = `${o.client_name} - ${o.number}`
  if (kind === 'policy') return makePdf(policyPages(o.number, address, sellers[0] ?? 'Current owner'), footer)
  if (kind === 'tax') return makePdf(taxPages(o.number, address), footer)
  return makePdf(
    formPages({
      number: o.number,
      client: o.client_name,
      file: o.client_file_number ?? 'Not given',
      product: o.product_name,
      tier: o.tier === 'rush' ? 'Rush' : 'Standard',
      address,
      buyers,
      sellers,
      received: day(o.received_at),
      due: day(o.due_at),
      notes: o.instructions ?? 'Full search with a typed report.',
    }),
    footer,
  )
}

export function draftPaper(d: DraftDetail, index: number): string {
  const f = d.message.attachments[index]
  const name = f?.filename ?? 'Attachment.pdf'
  const from = d.message.from_name ?? d.message.from_address
  const footer = `${from} - ${d.message.subject ?? 'Order email'}`
  if (/order|fkt/i.test(name))
    return makePdf(
      formPages({
        number: d.order_number ?? 'New order',
        client: from,
        file: d.client_file_number ?? 'Not given',
        product: 'Full search',
        tier: d.tier === 'rush' ? 'Rush' : 'Standard',
        address: place(d),
        buyers: d.buyers,
        sellers: d.sellers,
        received: day(d.message.received_at),
        due: 'As per turnaround',
        notes: 'Full search with a typed report.',
      }),
      footer,
    )
  if (/policy/i.test(name)) return makePdf(policyPages(d.order_number ?? 'pending', place(d), d.sellers[0] ?? 'Current owner'), footer)
  return makePdf(genericPages(name, from, d.message.subject ?? ''), footer)
}
