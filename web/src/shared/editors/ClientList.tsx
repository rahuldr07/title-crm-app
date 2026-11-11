import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { SecHead } from '@/shared/ui/PageHead'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { useClients } from '@/domain/company/clients'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import { money } from '@/shared/lib/format'
import { invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { clientFigures } from '@/domain/invoices/billing'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { Note } from '@/shared/ui/Layout'
import { Field } from '@/shared/ui/Form'
import { Checkbox } from '@/shared/ui/Controls'
import { bookRefusal, unreadNote as unreadNoteFor, useBook } from '@/domain/clients/clientBook'
import { blockedBy } from '@/shared/lib/buttonProps'

export function ClientList() {
  const navigate = useGo()
  const { toast } = useUi()
  const { editClient } = useClientEditor()
  const { can } = useSession()
  const pricing = can('pricing')
  const CLIENTS = useClients()
  const [showOff, setShowOff] = useState(false)
  const { server, unread } = useBook()
  const unreadNote = server ? unreadNoteFor(['clients', 'products'], unread) : null

  const list = CLIENTS.filter((c) => showOff || c.active !== false)
  useInvoiceStore()
  const invoices = server ? [] : invoicesNow(CLIENTS)
  const figs = new Map(list.map((c) => [c.n, server ? null : clientFigures(c, invoices)]))
  const off = CLIENTS.filter((c) => c.active === false).length

  const exportClients = () =>
    downloadCSV(csvName('clients'), [
      ['Client', 'Code', 'Email', 'Phone', 'Orders, all time', ...(pricing && !server ? ['Invoiced', 'Outstanding', 'Overdue'] : []), 'Status'],
      ...list.map((c) => [
        c.n,
        c.dn,
        c.e ?? '',
        c.p ?? '',
        figs.get(c.n)?.orders ?? '',
        ...(pricing && !server ? [figs.get(c.n)?.invoiced ?? 0, figs.get(c.n)?.outstanding ?? 0, figs.get(c.n)?.overdue ?? 0] : []),
        c.active === false ? 'Inactive' : 'Active',
      ]),
    ])

  const rows: DataRow[] = list.map((c) => {
    const f = figs.get(c.n)
    return {
    id: c.n,
    onClick: () => navigate({ to: '/clients/$clientCode', params: { clientCode: c.n } }),
    search: `${c.n} ${c.dn} ${c.e ?? ''}`,
    label: `Open ${c.n}`,
    c: [
      { v: <span className="text-primary font-semibold">{c.dn || c.n}</span>, sort: c.dn || c.n, s: c.dn && c.dn !== c.n ? <span className="font-mono">{c.n}</span> : undefined },
      { v: c.e || '—', s: c.p ? <span className="font-mono tabular-nums">{c.p}</span> : undefined },
      { v: f ? f.orders.toLocaleString() : '—', mono: true, sort: f?.orders },
      ...(pricing
        ? f
          ? [
              { v: money(f.invoiced), mono: true, sort: f.invoiced },
              { v: money(f.outstanding), mono: true, sort: f.outstanding },
              { v: f.overdue ? money(f.overdue) : '—', mono: true, sort: f.overdue, tone: f.overdue ? ('bad' as const) : undefined },
            ]
          : [{ v: '—', mono: true }, { v: '—', mono: true }, { v: '—', mono: true }]
        : []),
      { v: c.active === false ? 'Inactive' : 'Active', chip: c.active === false ? 'n' : 'v' },
    ],
  }
  })

  return (
    <>
      <SecHead
        sub={`${list.length} ${showOff ? 'total' : 'active'}${
          off && !showOff ? ` · ${off} inactive` : ''
        }. Each keeps its own formats, turnaround and rates.`}
        actions={
          <>
            <Field
              layout="wrap"
              className="flex min-h-6 items-center gap-2 text-13"
              label={<>{' '}Show inactive</>}
            >
              <Checkbox field checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            </Field>
            <Btn
              variant="outline"
              onClick={() => {
                const out = exportClients()
                toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} clients` })
              }}
            >
              Export
            </Btn>
            <Btn {...blockedBy(server && bookRefusal('manageClients', 'clients.manage', 'Changing a client'))} onClick={() => editClient()}>＋ Add client</Btn>
          </>
        }
      />

      <DataTable
        noun="clients"
        total={list.length}
        min={pricing ? 1000 : 720}
        mobile="cards"
        search="Search name, code or email"
        cols={[
          { l: 'Client', w: 190, f: 1.2, card: 'primary' },
          { l: 'Contact', w: 200, f: 1.1, card: 'secondary' },
          { l: 'Orders, all time', w: 120, num: true, card: pricing ? 'hide' : 'secondary' },
          ...(pricing
            ? [
                { l: 'Invoiced', w: 120, num: true },
                { l: 'Outstanding', w: 120, num: true, card: 'secondary' as const },
                { l: 'Overdue', w: 120, num: true, card: 'secondary' as const },
              ]
            : []),
          { l: 'Status', w: 100, card: 'secondary' },
        ]}
        rows={rows}
        emptyText="No client matches that."
      />

      {unreadNote ? <Note top={12}>{unreadNote}</Note> : null}

      {pricing && !server ? null : (
        <Note top={12}>
          {pricing
            ? 'Orders, invoiced, outstanding and overdue are not on the server yet, so they show a dash and are left out of the export.'
            : 'What each client has been invoiced and still owes needs permission to see pricing and invoices, so those columns are left out here and in the export.'}
        </Note>
      )}
    </>
  )
}
