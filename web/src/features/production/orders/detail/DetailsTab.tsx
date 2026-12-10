import { useState, type ReactNode } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Status } from '@/shared/ui/Chip'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { FixedBox } from '@/shared/ui/FixedBox'
import { Note } from '@/shared/ui/Layout'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtUsDate, isDate, parseUsDate, TZ, usDate } from '@/shared/lib/format'
import { useProducts } from '@/domain/clients/clientBook'
import { fieldRefusal, setOrderField } from '@/domain/orders/orderWrites'
import type { EditedOrder, OrderActor } from '@/domain/orders/orders'
import { changedKeys, DETAIL_KEYS, shown, type DetailKey, type DetailValues } from './detailsForm'

interface DetailFacts {
  clientFull: string | null
  county: string | null
  fee: string | null
  copyCost: string
  assignedTo: string | null
  department: string | null
  received: string
  sellers: string | null
  lender: string | null
  instructions: string | null
}

interface Props {
  o: EditedOrder
  me: OrderActor
  server: boolean
  before: DetailValues
  facts: DetailFacts
  assignments: ReactNode
  serverEdit: ReactNode
  onRefuse: (why: string | null) => void
  onNote: (text: string) => Promise<string | null> | string | null
  onSaved: (what: string) => void
}

const DATES: readonly DetailKey[] = ['ef', 'oe']

const Fixed = ({ v, date, long }: { v: string | null; date?: boolean; long?: boolean }) => <FixedBox long={!!long}>{v ? (date ? fmtUsDate(v) : v) : null}</FixedBox>

export function DetailsTab({ o, me, server, before, facts, assignments, serverEdit, onRefuse, onNote, onSaved }: Props) {
  const products = useProducts()
  const [vals, setVals] = useState(before)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const lockOf = (k: DetailKey): string | null => (server ? 'This order is on the server. Use Edit details below.' : fieldRefusal(me, o.id, k))
  const locks = [...new Set(DETAIL_KEYS.map(lockOf).filter((x): x is string => !!x))]
  const set = (k: DetailKey) => (v: string) => setVals((x) => ({ ...x, [k]: v }))
  const dirty = changedKeys(before, vals).length > 0 || !!note.trim()
  const stop = busy ? 'Saving.' : !dirty && 'Nothing has changed yet.'
  const editable = !server && DETAIL_KEYS.some((k) => !lockOf(k))

  const box = (k: DetailKey, label: string, opts: { wide?: boolean; long?: boolean; mono?: boolean; hint?: string } = {}) => {
    const lock = lockOf(k)
    if (lock) {
      const v = k === 'pr' ? (products.find((p) => p.id === vals.pr)?.n ?? vals.pr) : shown(vals[k])
      return (
        <Field key={k} label={label} as="text" wide={!!opts.wide}>
          <Fixed v={v} date={DATES.includes(k)} long={!!opts.long} />
        </Field>
      )
    }
    return (
      <Field key={k} label={label} wide={!!opts.wide} {...(opts.hint ? { hint: opts.hint } : {})}>
        {k === 'pr' ? (
          <Select<string> field value={vals.pr} onChange={set('pr')} options={products.map((p) => [p.id, `${p.id} — ${p.n}`] as const)} />
        ) : DATES.includes(k) ? (
          <DatePicker
            field
            zone={TZ}
            placeholder="Not given"
            value={vals[k] ? parseUsDate(vals[k]) : null}
            onChange={(d) => {
              if (!d || isDate(d)) set(k)(d ? usDate(d) : '')
            }}
          />
        ) : opts.long ? (
          <Textarea field rows={3} placeholder="Not given" value={vals[k]} onChange={(e) => set(k)(e.target.value)} />
        ) : (
          <Input field mono={!!opts.mono} placeholder="Not given" value={vals[k]} onChange={(e) => set(k)(e.target.value)} />
        )}
      </Field>
    )
  }

  const text = (label: string, v: ReactNode, wide = false) => (
    <Field key={label} label={label} as="text" wide={wide}>
      {typeof v === 'string' || v === null ? <Fixed v={v} long={wide} /> : <FixedBox>{v}</FixedBox>}
    </Field>
  )

  const save = async () => {
    setBusy(true)
    try {
      for (const k of changedKeys(before, vals)) {
        const refused = setOrderField(me, o.id, k, vals[k].trim())
        if (refused) return onRefuse(refused)
      }
      if (note.trim()) {
        const refused = await onNote(note.trim())
        if (refused) return onRefuse(refused)
        setNote('')
      }
      onRefuse(null)
      onSaved(o.id)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      <Card id="order">
        <CardHead title="Order information" />
        <CardBody>
          {locks.length ? <Note margin="0 0 12px">{locks.join(' ')}</Note> : null}
          <Fields>
            {text('Order no.', o.id)}
            {box('pr', 'Product', { hint: 'Moves the due date with it.' })}
            {text('Status', <Status code={o.stt} />)}
            {text('Client file no.', shown(o.ref))}
            {box('ef', 'Effective date')}
            {text('Client', o.cl)}
            {text('Client full name', facts.clientFull)}
            {box('bw', 'Borrower name')}
            {text('State', shown(o.st))}
            {text('County', facts.county)}
            {box('pi', 'Parcel ID', { mono: true })}
            {box('la', 'Loan amount', { mono: true })}
            {facts.fee === null ? null : text('Search fee', <span className="font-mono tabular-nums">{facts.fee}</span>)}
            <Field label="Copy cost" as="text">
              <FixedBox>
                <span data-charge="" className="font-mono tabular-nums">{facts.copyCost}</span>
              </FixedBox>
            </Field>
            {box('oe', 'Old effective date')}
            {box('nr', 'Names run')}
            {text('Assigned to', facts.assignedTo ?? 'Nobody yet')}
            {text('Department', facts.department)}
            {text('Received', facts.received)}
            {text('Sellers / owners', facts.sellers)}
            {text('Lender', facts.lender)}
            {box('ad', 'Property address', { wide: true, long: true })}
            {box('vs', 'Vesting', { wide: true, long: true })}
            {box('ld', 'Legal description', { wide: true, long: true })}
            {text('Special instructions', facts.instructions, true)}
            {server ? null : (
              <Field label="Notes" wide>
                <Textarea field rows={3} placeholder="Enter staff notes here..." value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            )}
          </Fields>
        </CardBody>
      </Card>
      {serverEdit}
      {assignments}
      {editable ? (
        <FormActions>
          {dirty && !busy ? (
            <Btn variant="outline" onClick={() => { setVals(before); setNote('') }}>
              Cancel
            </Btn>
          ) : null}
          <Btn variant="primary" {...blockedBy(stop)} onClick={() => void save()}>
            Save order
          </Btn>
        </FormActions>
      ) : null}
    </div>
  )
}
