import { useState } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { PRODUCTS } from '@/data/catalog'
import type { Client, Invoice, InvoiceLine } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClients } from '@/domain/company/clients'
import { useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { balance, draftOn, dueOn, invoicesNow } from '@/domain/invoices/invoices'
import { issueInvoice, issueProblem } from '@/domain/invoices/invoiceWrites'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'
import { useGo } from '@/shared/hooks/useGo'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { fmtDate, money, TZ } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useUi } from '@/shared/ui/UiProvider'
import type { FeedEntry } from '@/shared/ui/ActivityFeed'
import { Held } from '@/shared/ui/Held'
import { billDay, monthAfter, plural } from './billingMonth'
import { daysPastDue } from '@/domain/invoices/aging'
import { Card } from '@/shared/ui/Card'
import { InvoiceBody, Mono, type SheetLine } from './InvoiceSheet'
import { invoiceActions, invoiceNote, invoiceTrack, seedState, STATE_LABEL, type InvoiceState, type InvoiceWays } from './invoiceView'
import { ServerInvoicePage } from './ServerInvoiceDetail'

const WAYS: InvoiceWays = { issue: true, send: true, pay: true, credit: false, void: false }

const nameOf = (pr: string) => PRODUCTS.find((p) => p.id === pr)?.n ?? pr

const sheetLines = (lines: readonly InvoiceLine[]): SheetLine[] => lines.map((l) => ({ key: `${l.pr}-${l.unit}`, name: nameOf(l.pr), qty: l.qty, unit: money(l.unit), amount: money(l.amt) }))

const LABEL = { issue: 'Issue invoice', send: 'Send to client', pay: 'Record a payment' } as const

function SeedInvoice({ id, client, month }: { id: string; client: Client; month: string }) {
  const { me, tenant } = useSession()
  const { toast } = useUi()
  const navigate = useGo()
  const [fault, setFault] = useState<string | null>(null)
  const clients = useClients()
  const { payments } = useInvoiceStore()
  const all = invoicesNow(clients)
  const openClient = () => navigate({ to: '/clients/$clientCode', params: { clientCode: client.n } })
  const actions = useInvoiceActions(openClient)
  const day = billDay(month)
  const found = all.find((i) => i.id === id)
  if (id === 'draft' ? !day : !found) return <NotFoundRecord what="invoice" backTo="/billing" backLabel="Billing" />
  const draft = draftOn(client.n, day, all)
  const i: Invoice | null = found ?? null
  const state: InvoiceState = i ? seedState(i) : 'draft'
  const amt = i ? i.amt : draft.amt
  const orders = i ? i.orders : draft.orders.length
  const lines: SheetLine[] = i ? (i.lines ? sheetLines(i.lines) : [{ key: 'all', name: `${plural(i.orders, 'order')} for ${i.m}`, qty: i.orders, unit: '—', amount: money(i.amt) }]) : sheetLines(draft.lines)
  const owed = i ? balance(i) : 0
  const problem = !i && day ? issueProblem({ cl: client.n, issued: day }, all) : null
  const { primary: next, more } = invoiceActions(state, WAYS)
  const primary = problem ? null : next
  const lateDays = i?.st === 'overdue' ? daysPastDue(i, client.terms) : 0
  const [label, kind] = i?.st === 'overdue' ? ([`${lateDays} day${lateDays === 1 ? '' : 's'} late`, 'd'] as const) : STATE_LABEL[state]

  const issue = () => {
    const saved = issueInvoice(me, { cl: client.n, issued: day ?? new Date(NaN) })
    setFault(saved.refused)
    if (!saved.id) return
    toast({ title: `${saved.id} issued to ${client.n}`, rec: saved.id, text: `${money(draft.amt)} for ${plural(draft.orders.length, 'order')}.` })
    navigate({ to: '/billing/$invoiceId', params: { invoiceId: saved.id }, search: { m: month }, replace: true })
  }
  const run = { issue, send: () => i && actions.send(i), pay: () => i && actions.takePayment(i) }
  const csv = () => {
    const out = downloadCSV(csvName(i?.id ?? `draft-${client.n}`), [['Product', 'Orders', 'Price', 'Amount'], ...lines.map((l) => [l.name, l.qty, l.unit, l.amount]), ['Total', orders, '', money(amt)]])
    toast({ title: out.name, rec: 'Export', text: plural(lines.length, 'line') })
  }

  const paidEarlier = i ? i.paid - payments.filter((p) => p.inv === i.id).reduce((a, p) => a + p.amt, 0) : 0
  const feed: FeedEntry[] = i
    ? [
        ...payments
          .filter((p) => p.inv === i.id)
          .map((p, n) => ({ id: `p${n}`, who: '', text: <>Payment of <Mono>{money(p.amt)}</Mono> recorded{p.ref ? ` · ${p.ref}` : ''}</>, when: `${fmtDate(p.on)} ${TZ}` }))
          .reverse(),
        ...(paidEarlier > 0 ? [{ id: 'early', who: '', text: <><Mono>{money(paidEarlier)}</Mono> paid (recorded as one total)</>, when: `by ${fmtDate(i.issued)} ${TZ}` }] : []),
        ...(i.sent ? [{ id: 'sent', who: '', text: 'Sent to the client', when: `${fmtDate(i.sent)} ${TZ}` }] : []),
        { id: 'issued', who: '', text: <>Issued for <Mono>{money(i.amt)}</Mono></>, when: `${fmtDate(i.issued)} ${TZ}` },
      ]
    : []

  return (
    <div className="contents print:[main:has(&)>nav]:hidden">
      <div className="contents print:hidden">
      <PageHead
        parent={{ to: '/billing', label: 'Billing', search: { m: i?.m ?? month } }}
        title={i ? `Invoice ${i.id}` : `Draft invoice for ${client.n}`}
        sub={
          <>
            <Chip kind={kind}>{label}</Chip> {client.n} · {i?.m ?? month} · {plural(orders, 'order')} ·{' '}
            {i && owed > 0 && owed < amt ? (
              <>
                <Mono>{money(owed)}</Mono> still owed of <Mono>{money(amt)}</Mono>
              </>
            ) : (
              <Mono>{money(amt)}</Mono>
            )}
          </>
        }
        actions={
          primary ? (
            <Held>
              <Btn key={primary} onClick={run[primary]}>
                {LABEL[primary]}
              </Btn>
            </Held>
          ) : null
        }
        more={more.flatMap((m) => (m === 'csv' ? [{ label: 'Download as CSV', onSelect: csv }] : m === 'client' ? [{ label: `Open ${client.n}`, onSelect: openClient }] : []))}
      />
      <Fault text={fault ?? problem} />
      </div>
      <InvoiceBody
        state={state}
        track={invoiceTrack(state, WAYS).map((s) => (s.state === 'now' && state === 'part' && i ? { ...s, meta: `${money(i.paid)} in so far` } : s))}
        note={invoiceNote(state, client.n, plural(orders, 'order'))}
        sheet={{
          company: tenant.name,
          number: i?.id ?? null,
          billTo: client.n,
          period: `Orders sent up to ${fmtDate(i?.issued ?? day ?? new Date(NaN))} ${TZ}`,
          dates: i ? `${fmtDate(i.issued)} · ${fmtDate(dueOn(i, client.terms))}` : `Not issued · ${client.terms}`,
          lines,
          total: money(amt),
          shown: i && owed > 0 && owed < amt ? ['Still owed', money(owed)] : ['Total', money(amt)],
          terms: `No tax is charged. Payment terms: ${client.terms || 'not set'}.`,
        }}
        feed={feed}
        aside={
          i ? null : (
            <Card padded>
              <h2 className="tf-heading">Before you issue</h2>
              <ul className="m-0 mt-2 grid list-none gap-1.5 p-0 text-sm">
                <li>
                  {plural(orders, 'order')} · {plural(lines.length, 'product')} · {draft.lines.some((l) => !(l.unit > 0)) ? 'some have no price' : 'all priced'}
                </li>
                <li>Orders delivered after {fmtDate(day ?? new Date(NaN))} go on {monthAfter(month)}’s invoice.</li>
              </ul>
            </Card>
          )
        }
      />
    </div>
  )
}

function SeedRoute() {
  const { invoiceId } = useParams({ from: '/billing/$invoiceId' })
  const search = useSearch({ from: '/billing/$invoiceId' })
  const clients = useClients()
  useInvoiceStore()
  const found = invoicesNow(clients).find((i) => i.id === invoiceId)
  const client = clients.find((c) => c.n === (found?.cl ?? search.client))
  if (!client) return <NotFoundRecord what="invoice" backTo="/billing" backLabel="Billing" />
  return <SeedInvoice id={invoiceId} client={client} month={found?.m ?? search.m ?? ''} />
}

export default function InvoiceRoute() {
  const server = useInvoiceBook().server
  const { invoiceId } = useParams({ from: '/billing/$invoiceId' })
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Invoice" needs={['invoices.view']} connected={server} server={<ServerInvoicePage key={invoiceId} id={invoiceId} />} seed={<SeedRoute />} />
    </RequireCap>
  )
}
