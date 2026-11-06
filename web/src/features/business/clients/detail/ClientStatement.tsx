import { MailButton } from '@/shared/ui/Anchor'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { now } from '@/shared/lib/clock'
import { fmtDate, money } from '@/shared/lib/format'
import { invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { useClients } from '@/domain/company/clients'
import { statementOf } from '@/domain/invoices/statement'
import type { Client } from '@/data/types'
import { statementMail } from './statementMail'

export function ClientStatement({ client: c }: { client: Client }) {
  const { payments } = useInvoiceStore()
  const clients = useClients()
  const { toast } = useUi()
  const today = now()
  const s = statementOf(c, invoicesNow(clients), payments, today)
  const mail = statementMail(c, s, today)

  return (
    <>
      <Inline gap={8} wrap className="mb-2.5 items-baseline justify-between">
        <Note size="body" margin={0}>
          Statement of account as of {fmtDate(today)} ET · <b className="font-mono tabular-nums">{money(s.owed)}</b> owed
          {s.overdue ? <>, <b className="font-mono tabular-nums text-destructive-strong">{money(s.overdue)}</b> past due</> : null}.
        </Note>
        {c.e.trim() ? (
          <MailButton href={mail} onClick={() => toast({ title: 'Statement opened in your mail app', rec: c.n })}>
            Email statement
          </MailButton>
        ) : (
          <Btn size="sm" variant="outline" disabled why={`${c.n} has no billing email — add one with Edit client.`}>
            Email statement
          </Btn>
        )}
      </Inline>
      <Card>
        <CardHead title="Still open" />
        <DataTable
          frame={false}
          noun="invoices"
          paged={false}
          min={520}
          cols={[
            { l: 'Invoice', f: 1 },
            { l: 'Due', w: 110, f: 0 },
            { l: 'Days past due', w: 120, f: 0, num: true },
            { l: 'Owed', w: 120, f: 0, num: true },
          ]}
          rows={s.open.map((o) => ({
            id: o.i.id,
            c: [
              { v: `${o.i.id} · ${o.i.m}`, mono: true },
              { v: fmtDate(o.due), mono: true, sort: +o.due },
              { v: o.late ? o.late : '—', mono: true, tone: o.late ? 'bad' : undefined, sort: o.late },
              { v: money(o.bal), mono: true, sort: o.bal },
            ],
          }))}
          emptyText={`${c.n} owes nothing. Every invoice is paid.`}
        />
      </Card>
      <Card top={16}>
        <CardHead title="Activity" />
        <DataTable
          frame={false}
          noun="entries"
          min={620}
          cols={[
            { l: 'Date', w: 110, f: 0 },
            { l: 'Entry', f: 2 },
            { l: 'Charged', w: 110, f: 0, num: true },
            { l: 'Paid', w: 110, f: 0, num: true },
            { l: 'Balance', w: 120, f: 0, num: true },
          ]}
          rows={s.lines.map((l) => ({
            id: l.key,
            c: [
              { v: fmtDate(l.on), mono: true, sort: +l.on },
              { v: l.what },
              { v: l.charge ? money(l.charge) : '—', mono: true, sort: l.charge },
              { v: l.credit ? money(l.credit) : '—', mono: true, sort: l.credit },
              { v: money(l.running), mono: true, sort: l.running },
            ],
          }))}
          emptyText={`Nothing has been invoiced to ${c.n} yet, so the statement is empty.`}
        />
      </Card>
      <Note top={10}>Dates are Eastern. Invoices billed and paid before this register are one line; a part payment made before it shows on the day its invoice was issued.</Note>
    </>
  )
}
