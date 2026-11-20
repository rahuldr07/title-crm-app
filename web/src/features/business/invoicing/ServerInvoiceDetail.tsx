import { useSession } from '@/domain/auth/SessionProvider'
import { usd } from '@/domain/clients/clients.map'
import { invoiceRefusal, useInvoiceBook } from '@/domain/invoices/invoiceBook'
import type { InvoiceStatus } from '@/domain/invoices/invoices.api'
import { METHOD_LABEL, toCents } from '@/domain/invoices/invoices.map'
import { useInvoiceDetail, useInvoiceWrites, useInvoiceWritesPending } from '@/domain/invoices/useInvoicesServer'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { AppError } from '@/shared/lib/errors'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import type { FeedEntry } from '@/shared/ui/ActivityFeed'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { useConfirm } from '@/shared/ui/Confirm'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { Held } from '@/shared/ui/Held'
import { plural, serverMonthLabel } from './billingMonth'
import { InvoiceBody, Mono } from './InvoiceSheet'
import { invoiceActions, invoiceNote, invoiceTrack, STATE_LABEL, type InvoiceState, type InvoiceWays } from './invoiceView'
import { CreditForm, IssueForm, PayForm } from './ServerInvoiceForms'
import { day } from './ServerInvoices'

const stateOf = (status: InvoiceStatus, paid: string): InvoiceState =>
  status === 'partly_paid' ? 'part' : status === 'overdue' ? (toCents(paid) > 0n ? 'part' : 'issued') : status

const LABEL = { issue: 'Issue invoice', send: 'Send to client', pay: 'Record a payment' } as const

export function ServerInvoicePage({ id }: { id: string }) {
  const q = useInvoiceDetail(id)
  const book = useInvoiceBook()
  const writes = useInvoiceWrites()
  const pending = useInvoiceWritesPending()
  const { tenant } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const [fault, refuse] = useRefusal()
  if (q.isError) {
    if (q.error instanceof AppError && q.error.status === 404) return <NotFoundRecord what="invoice" backTo="/billing" backLabel="Billing" />
    return (
      <>
        <PageHead parent={{ to: '/billing', label: 'Billing' }} title="Invoice" />
        <Banner tone="danger">The invoice could not be read from the server. Reload to try again.</Banner>
      </>
    )
  }
  const i = q.data
  if (!i) return <Note top={12}>Loading the invoice from the server.</Note>
  const manage = !invoiceRefusal(book, 'manage', 'Changing this invoice')
  const ways: InvoiceWays = { issue: manage, send: false, pay: !invoiceRefusal(book, 'record', 'Recording a payment'), credit: manage, void: manage }
  const state = stateOf(i.status, i.paid)
  const { primary, more } = invoiceActions(state, ways)
  const [label, kind] = i.status === 'overdue' ? (['Past due', 'd'] as const) : state === 'issued' ? (['Issued, waiting for payment', 'b'] as const) : STATE_LABEL[state]
  const month = i.month ? serverMonthLabel(i.month) : 'one order'
  const orders = plural(i.lines.filter((l) => l.order_id).length || i.lines.length, 'order')
  const done = (spec: ToastSpec) => {
    closeModal()
    toast(spec)
  }
  const run = {
    issue: () => openModal({ title: `Issue the draft for ${i.client_code}`, body: <IssueForm invoice={i} onCancel={closeModal} onDone={done} /> }),
    send: () => undefined,
    pay: () => openModal({ title: `Record a payment from ${i.client_code}`, body: <PayForm invoice={i} onCancel={closeModal} onDone={done} /> }),
  }
  const voidIt = () =>
    ask({
      intent: 'loss',
      title: 'Void this draft?',
      body: `Its ${orders} become unbilled again, ready for a new draft.`,
      confirm: 'Void the draft',
      cancel: 'Keep the draft',
      reason: { label: 'Reason', placeholder: 'For example: drafted before the month closed' },
      onConfirm: async (why) => {
        const out = await writes.void(i.id, (why ?? '').trim())
        if (refuse(out.error)) toast({ title: 'Draft voided', rec: i.client_code, text: 'Its orders are unbilled again.' })
      },
    })
  const csv = () => {
    const out = downloadCSV(csvName(i.number ?? `draft-${i.client_code}`), [['Description', 'Quantity', 'Unit', 'Amount'], ...i.lines.map((l) => [l.description, l.quantity, l.unit_amount, l.amount]), ['Total', '', '', i.total]])
    toast({ title: out.name, rec: 'Export', text: plural(i.lines.length, 'line') })
  }
  const feed: FeedEntry[] = [
    ...(i.voided_at ? [{ id: 'void', who: '', text: 'Draft voided', ...(i.void_note ? { quote: i.void_note } : {}), when: `${day(i.voided_at.slice(0, 10))} ET` }] : []),
    ...i.credit_notes.map((c) => ({ id: c.id, who: '', text: <>Credit note {c.number} for <Mono>{usd(c.amount)}</Mono></>, quote: c.reason_note, when: `${day(c.issued_on)} ET` })),
    ...i.payments.map((p) => ({ id: p.id, who: '', text: <>Payment of <Mono>{usd(p.amount)}</Mono> by {METHOD_LABEL[p.method]}{p.reference ? ` · ${p.reference}` : ''}</>, when: `${day(p.received_on)} ET` })),
    ...(i.issued_on ? [{ id: 'issued', who: '', text: <>Issued for <Mono>{usd(i.total)}</Mono></>, when: `${day(i.issued_on)} ET` }] : []),
  ]
  const owed = toCents(i.outstanding) > 0n && toCents(i.outstanding) < toCents(i.total) && state !== 'draft' && state !== 'void'

  return (
    <div className="contents print:[main:has(&)>nav]:hidden">
      <div className="contents print:hidden">
      <PageHead
        parent={{ to: '/billing', label: 'Billing', ...(i.month ? { search: { m: i.month } } : {}) }}
        title={state === 'draft' ? `Draft invoice for ${i.client_code}` : state === 'void' ? `Void draft for ${i.client_code}` : `Invoice ${i.number ?? ''}`}
        sub={
          <>
            <Chip kind={kind}>{label}</Chip> {i.client_name} · {month} · {orders} ·{' '}
            {owed ? (
              <>
                <Mono>{usd(i.outstanding)}</Mono> still owed of <Mono>{usd(i.total)}</Mono>
              </>
            ) : (
              <Mono>{usd(i.total)}</Mono>
            )}
            {toCents(i.credited) > 0n ? <> · <Mono>{usd(i.credited)}</Mono> credited</> : null}
          </>
        }
        actions={
          primary ? (
            <Held>
              <Btn key={primary} busy={pending} onClick={run[primary]}>
                {LABEL[primary]}
              </Btn>
            </Held>
          ) : null
        }
        more={more.map((m) =>
          m === 'credit'
            ? { label: 'Credit note', onSelect: () => openModal({ title: `Credit note on ${i.number ?? 'this invoice'}`, body: <CreditForm invoice={i} onCancel={closeModal} onDone={done} /> }) }
            : m === 'void'
              ? { label: 'Void the draft', danger: true, onSelect: voidIt }
              : m === 'csv'
                ? { label: 'Download as CSV', onSelect: csv }
                : { label: `Open ${i.client_name}`, onSelect: () => navigate({ to: '/clients/$clientCode', params: { clientCode: i.client_name } }) },
        )}
      />
      <Fault text={fault} />
      </div>
      <InvoiceBody
        state={state}
        track={invoiceTrack(state, ways).map((s) => (s.state === 'now' && state === 'part' ? { ...s, meta: `${usd(i.paid)} in so far` } : s))}
        note={invoiceNote(state, i.client_name, orders)}
        sheet={{
          company: tenant.name,
          number: i.number,
          billTo: i.client_name,
          period: i.month ? `Orders sent in ${month}` : 'One order',
          dates: i.issued_on ? `${day(i.issued_on)} · ${day(i.due_on)}` : 'Not issued · due by the client’s terms',
          lines: i.lines.map((l) => ({ key: l.id, name: l.description, qty: l.quantity, unit: usd(l.unit_amount), amount: usd(l.amount) })),
          total: usd(i.total),
          shown: owed ? ['Still owed', usd(i.outstanding)] : ['Total', usd(i.total)],
          terms: 'Once issued, only payments and credit notes change this invoice.',
        }}
        feed={feed}
      />
    </div>
  )
}
