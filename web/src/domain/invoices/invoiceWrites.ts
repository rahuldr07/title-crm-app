import { now } from '@/shared/lib/clock'
import { fmtDate, fmtDT, isDate, iso, money, monthLabel, r2, TZ } from '@/shared/lib/format'
import { nextId } from '@/shared/lib/ids'
import { refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import { currentClients } from '@/domain/company/clients'
import { balance, draftOn, invoicesNow, monthIndex, type InvoiceDraft } from './invoices'
import { invoiceStore } from './invoiceStore'
import type { Client, Invoice } from '@/data/types'

const INVOICE_CAPABILITY = 'pricing'

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

export function recordPayment(actor: Actor, invoiceId: string, amount: number, on: Date = now(), ref = ''): string | null {
  const refused = refusal(actor, INVOICE_CAPABILITY, 'Recording a payment')
  if (refused) return refused
  const inv = invoicesNow().find((i) => i.id === invoiceId)
  if (!inv) return 'That invoice is not in the register.'
  if (!(amount > 0)) return 'A payment has to be above zero.'
  const owed = balance(inv)
  if (r2(amount) > owed) return `That is more than the ${money(owed)} still owed on ${invoiceId}.`
  if (dayOf(on) > dayOf(now())) return `A payment cannot be received after today, ${fmtDate(now())}.`
  if (dayOf(on) < dayOf(inv.issued)) return `A payment cannot be received before ${invoiceId} was issued on ${fmtDate(inv.issued)}.`
  invoiceStore.update((s) => ({ ...s, payments: [...s.payments, { inv: invoiceId, amt: r2(amount), on, ref: ref.trim() }] }))
  return null
}

function draftProblem({ cl, issued }: InvoiceDraft, all: Invoice[]): string | null {
  if (!isDate(issued)) return 'The day it is issued, as a date.'
  const m = monthLabel(issued)
  if (monthIndex(issued) > monthIndex(now()))
    return `${m} has not begun — an invoice is for a month that has ended or is under way, so date it ${monthLabel(now())} or earlier.`
  const clash = all.find((i) => i.cl === cl && i.m === m)
  if (clash) return `${cl} already has ${clash.id} for ${m} — record a payment against it, or choose another month.`
  return null
}

export function issueProblem(draft: InvoiceDraft, all: Invoice[] = invoicesNow()): string | null {
  const problem = draftProblem(draft, all)
  if (problem) return problem
  const { orders, amt } = draftOn(draft.cl, draft.issued, all)
  if (!orders.length) return `${draft.cl} has no delivered orders waiting for an invoice up to ${fmtDate(draft.issued)}.`
  return amt > 0 ? null : 'An invoice has to be above zero.'
}

export function issueInvoice(actor: Actor, draft: InvoiceDraft): Saved {
  const refused = refusal(actor, INVOICE_CAPABILITY, 'Issuing an invoice')
  if (refused) return { id: null, refused }
  const client = currentClients().find((c) => c.n === draft.cl)
  if (!client) return { id: null, refused: 'Choose the client to bill.' }
  const all = invoicesNow()
  const problem = issueProblem(draft, all)
  if (problem) return { id: null, refused: problem }
  const { issued } = draft
  const { orders, lines, amt } = draftOn(client.n, issued, all)
  const id = nextId(`INV-${iso(issued).slice(0, 7)}`, all.map((i) => i.id), 2)
  const invoice: Invoice = {
    id,
    cl: client.n,
    code: client.dn,
    m: monthLabel(issued),
    mi: monthIndex(issued),
    amt,
    paid: 0,
    orders: orders.length,
    issued,
    st: 'open',
    ids: orders.map((o) => o.id),
    lines,
  }
  invoiceStore.update((s) => ({ ...s, issued: [invoice, ...s.issued] }))
  return { id, refused: null }
}

export function sendRefusal(actor: Actor, invoice: Invoice | undefined, clients: Client[] = currentClients()): string | null {
  const refused = refusal(actor, INVOICE_CAPABILITY, 'Sending an invoice')
  if (refused) return refused
  if (!invoice) return 'That invoice is not in the register.'
  if (invoice.sent) return `${invoice.id} was already sent on ${fmtDT(invoice.sent)} ${TZ}.`
  if (!clients.find((c) => c.n === invoice.cl)?.e.trim()) return `${invoice.cl} has no billing email — add one on the client first.`
  return null
}

export function sendInvoice(actor: Actor, id: string): string | null {
  const refused = sendRefusal(actor, invoicesNow().find((i) => i.id === id))
  if (refused) return refused
  invoiceStore.update((s) => ({ ...s, sent: { ...s.sent, [id]: now() } }))
  return null
}
