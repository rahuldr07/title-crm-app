import { Fault } from '@/shared/ui/Fault'
import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { inr2 } from '@/domain/company/money'
import { pettyRefusal, usePettyBook } from '@/domain/pettyCash/pettyBook'
import { usePettyWrites, usePettyWritesPending } from '@/domain/pettyCash/usePettyServer'
import { amountProblem, num, overCeiling, unvouched } from '@/domain/pettyCash/petty.map'
import type { EntryKindCode } from '@/domain/pettyCash/petty.api'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { fmtDate } from '@/shared/lib/format'
import { dayDate, istStamp } from '@/shared/lib/ist'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { shortWords } from '@/features/hrms/petty-cash/petty'

function EntryModal({ boxId, onDone }: { boxId: string; onDone: (spec: ToastSpec) => void }) {
  const writes = usePettyWrites()
  const busy = usePettyWritesPending()
  const [kind, setKind] = useState<EntryKindCode>('debit')
  const [what, setWhat] = useState('')
  const [party, setParty] = useState('')
  const [amount, setAmount] = useState('')
  const [receipt, setReceipt] = useState('yes')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const problem = amountProblem(amount) ?? (what.trim() ? null : 'Say what it was for.')
    if (problem) return setFault(problem)
    const out = await writes.entry(boxId, { kind, what: what.trim(), ...(party.trim() ? { party: party.trim() } : {}), amount: Number(amount).toFixed(2), receipt: receipt === 'yes' })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Entry recorded', rec: what.trim() })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Kind">
          <Select label="Kind" value={kind} onChange={setKind} options={[['debit', 'Paid out'], ['credit', 'Cash in']]} />
        </Field>
        <Field label="Amount">
          <Input label="Amount" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="What for" wide>
          <Input label="What for" value={what} onChange={(e) => setWhat(e.target.value)} />
        </Field>
        <Field label="Paid to or received from">
          <Input label="Paid to or received from" value={party} onChange={(e) => setParty(e.target.value)} />
        </Field>
        <Field label="Receipt">
          <Select label="Receipt" value={receipt} onChange={setReceipt} options={[['yes', 'Have a receipt'], ['no', 'No receipt']]} />
        </Field>
      </Fields>
      <FormActions>
        <Btn submit busy={busy}>
          Record
        </Btn>
      </FormActions>
    </form>
  )
}

function CountModal({ boxId, onDone }: { boxId: string; onDone: (spec: ToastSpec) => void }) {
  const writes = usePettyWrites()
  const busy = usePettyWritesPending()
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const n = Number(counted)
    if (!counted.trim() || !Number.isFinite(n) || n < 0) return setFault('Enter what you counted.')
    const out = await writes.count(boxId, { counted: n.toFixed(2), ...(note.trim() ? { note: note.trim() } : {}) })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Count recorded' })
  }
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void send() }}>
      <Fault text={fault} />
      <Fields>
        <Field label="Cash counted">
          <Input label="Cash counted" type="number" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} />
        </Field>
        <Field label="Note" wide>
          <Textarea label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn submit busy={busy}>
          Save count
        </Btn>
      </FormActions>
    </form>
  )
}

export function ServerPetty() {
  const book = usePettyBook()
  const { openModal, closeModal, toast } = useUi()
  const box = book.boxes.find((b) => !b.retired) ?? book.boxes[0]
  const rules = useRulesLink('petty', true)
  const done = (spec: ToastSpec) => {
    closeModal()
    toast(spec)
  }
  const recordRefusal = pettyRefusal(book, 'Recording an entry', 'record', 'ledger')
  const countRefusal = pettyRefusal(book, 'Counting the box', 'count', 'counts')

  if (!box) {
    return (
      <>
        <PageHead band title="Petty cash" />
        {book.unread.includes('boxes') ? (
          <Banner tone="danger" title="Petty cash could not be read from the server">
            Reload to try again.
          </Banner>
        ) : (
          <Note top={12}>No cash box is set up yet. A company admin opens one.</Note>
        )}
      </>
    )
  }

  const noReceipt = unvouched(book.ledger)
  const over = overCeiling(book.ledger, box)
  const month = istToday().slice(0, 7)
  const spent = book.ledger.filter((e) => e.kind === 'debit' && e.occurred_on.startsWith(month)).reduce((a, e) => a + num(e.amount), 0)
  const lastCount = [...book.counts].sort((a, b) => b.counted_at.localeCompare(a.counted_at))[0]
  const short = lastCount?.variance ? -num(lastCount.variance) : null
  const sumOf = (kind: 'credit' | 'debit') => book.ledger.filter((e) => e.kind === kind).reduce((a, e) => a + num(e.amount), 0)

  return (
    <>
      <PageHead
        band
        title="Petty cash"
        sub={`${box.name} · kept by ${box.custodian_name} · All times IST`}
        more={rules}
        actions={
          <>
            <Btn variant="outline" {...blockedBy(countRefusal)} onClick={() => openModal({ title: 'Count cash', body: <CountModal boxId={box.id} onDone={done} /> })}>
              Count cash
            </Btn>
            <Btn {...blockedBy(recordRefusal)} onClick={() => openModal({ title: 'Petty cash entry', body: <EntryModal boxId={box.id} onDone={done} /> })}>
              ＋ Add an entry
            </Btn>
          </>
        }
        figures={
          <Kpis>
            <Kpi title="Cash available" value={inr2(num(box.balance))} detail={`Cash fund ${inr2(num(box.float_amount))}`} />
            <Kpi title="Spent this month" value={inr2(spent)} detail="paid out of the box" />
            <Kpi title="Last counted" value={box.last_counted_on ? `${fmtDate(dayDate(box.last_counted_on))} IST` : 'Never'} detail={box.count_due ? 'a count is due' : `every ${box.count_every_days} days`} />
            <Kpi
              title="Last cash check"
              value={!lastCount ? '—' : short === null ? inr2(num(lastCount.counted)) : short ? `${shortWords(short)} ${inr2(Math.abs(short))}` : 'Matched'}
              tone={short ? 'bad' : short === 0 && lastCount ? 'ok' : undefined}
              detail={!lastCount ? 'not counted yet' : short === null ? 'counted, no ledger figure to compare' : 'Compared with cash records'}
            />
          </Kpis>
        }
      />
      {book.unread.length ? (
        <Banner tone="danger" title="Part of petty cash could not be read from the server">
          {book.unread.join(', ')}. Reload to try again.
        </Banner>
      ) : null}
      {box.count_due ? (
        <Banner tone="warning" title="Cash count is due" top={14}>
          Count the cash and compare it with the recorded balance.
        </Banner>
      ) : null}
      {noReceipt.length ? (
        <Banner tone="danger" title={`${noReceipt.length} payment${noReceipt.length === 1 ? '' : 's'} with no receipt`} top={14}>
          {noReceipt.map((e) => `${e.what} (${inr2(num(e.amount))})`).join(' · ')}
        </Banner>
      ) : null}
      {over.length ? (
        <Banner tone="warning" title={`${over.length} payment${over.length === 1 ? '' : 's'} above the ${inr2(num(box.entry_limit))} cash ceiling`} top={14}>
          Larger payments belong on a bank transfer against an invoice.
        </Banner>
      ) : null}
      <Card top={16}>
        <CardHead title="Cash transactions" />
        <DataTable
          noun="entries"
          min={760}
          mobile="cards"
          cols={[{ l: 'Date (IST)', w: 120, f: 0 }, { l: 'Purpose', card: 'primary' }, { l: 'Person', w: 140, f: 0 }, { l: 'In', w: 120, f: 0, num: true }, { l: 'Out', w: 120, f: 0, num: true }, { l: 'Balance', w: 120, f: 0, num: true }, { l: 'Voucher', w: 110, f: 0 }]}
          rows={book.ledger.map((r) => ({
            id: r.id,
            c: [
              { v: fmtDate(dayDate(r.occurred_on)), sort: r.occurred_on },
              { v: r.what },
              { v: r.party ?? '—' },
              { v: r.kind === 'credit' ? inr2(num(r.amount)) : '—', mono: true },
              { v: r.kind === 'debit' ? inr2(num(r.amount)) : '—', mono: true },
              { v: inr2(num(r.balance_after)), mono: true },
              { v: r.kind === 'debit' && !r.receipt ? `${r.voucher} · no receipt` : r.voucher, bad: r.kind === 'debit' && !r.receipt },
            ],
          }))}
          footer={['Total', null, null, inr2(sumOf('credit')), inr2(sumOf('debit')), inr2(num(box.balance)), null]}
          emptyText="Nothing has been recorded yet."
        />
      </Card>
      <Card top={16}>
        <CardHead title="Cash count history" />
        <DataTable
          noun="counts"
          min={560}
          mobile="cards"
          cols={[{ l: 'When (IST)', w: 200, f: 0 }, { l: 'Counted', w: 120, f: 0, num: true }, { l: 'Ledger', w: 120, f: 0, num: true }, { l: 'Cash difference', w: 160, f: 0 }, { l: 'Note' }]}
          rows={book.counts.map((c) => ({
            id: c.id,
            c: [
              { v: istStamp(c.counted_at) },
              { v: inr2(num(c.counted)), mono: true },
              { v: c.expected ? inr2(num(c.expected)) : '—', mono: true },
              { v: c.variance === null ? '—' : num(c.variance) ? `${shortWords(-num(c.variance))} ${inr2(Math.abs(num(c.variance)))}` : 'Matched', bad: num(c.variance ?? '0') !== 0 },
              { v: c.note ?? '—' },
            ],
          }))}
          emptyText="The box has not been counted yet."
        />
      </Card>
    </>
  )
}
