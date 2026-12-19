import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Select, Textarea } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Fault } from '@/shared/ui/Fault'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtUsDate, isDate, parseUsDate, TZ, usDate } from '@/shared/lib/format'
import { useProducts } from '@/domain/clients/clientBook'
import { fieldRefusal, setOrderField } from '@/domain/orders/orderWrites'
import type { OrderActor } from '@/domain/orders/orders'
import { changedKeys, DETAIL_KEYS, shown, type DetailKey, type DetailValues } from '@/features/production/orders/detail/detailsForm'

interface OrderFactsLine {
  clientFull: string | null
  county: string | null
  holder: string
  received: string
}

const LABEL: Record<DetailKey, string> = {
  pr: 'Product',
  ef: 'Effective date',
  bw: 'Borrower',
  pi: 'Parcel ID',
  la: 'Loan amount',
  oe: 'Old effective date',
  nr: 'Names run',
  ad: 'Property address',
  vs: 'Vesting',
  ld: 'Legal description',
}

const DATES: readonly DetailKey[] = ['ef', 'oe']

const MONO: readonly DetailKey[] = ['pi', 'la']

const LONG: readonly DetailKey[] = ['ad', 'vs', 'ld']

const ORDER: readonly DetailKey[] = ['pr', 'ef', 'bw', 'pi', 'la', 'oe', 'nr', 'ad', 'vs', 'ld']

function SeedEditForm({ me, orderId, before, onCancel, onSaved }: { me: OrderActor; orderId: string; before: DetailValues; onCancel: () => void; onSaved: () => void }) {
  const products = useProducts()
  const [vals, setVals] = useState(before)
  const [fault, setFault] = useState<string | null>(null)
  const open = ORDER.filter((k) => !fieldRefusal(me, orderId, k))
  const locks = [...new Set(DETAIL_KEYS.map((k) => fieldRefusal(me, orderId, k)).filter((x): x is string => !!x))]
  const set = (k: DetailKey) => (v: string) => setVals((x) => ({ ...x, [k]: v }))
  const save = () => {
    const changed = changedKeys(before, vals)
    if (!changed.length) return setFault('Nothing was changed.')
    for (const k of changed) {
      const refused = setOrderField(me, orderId, k, vals[k].trim())
      if (refused) return setFault(refused)
    }
    onSaved()
  }
  return (
    <div className="grid gap-3">
      <Fault text={fault} />
      {locks.length ? <Note margin={0}>{locks.join(' ')}</Note> : null}
      <Fields>
        {open.map((k) => (
          <Field key={k} label={LABEL[k]} wide={LONG.includes(k)} {...(k === 'pr' ? { hint: 'Moves the due date with it.' } : {})}>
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
            ) : LONG.includes(k) ? (
              <Textarea field rows={3} placeholder="Not given" value={vals[k]} onChange={(e) => set(k)(e.target.value)} />
            ) : (
              <Input field mono={MONO.includes(k)} placeholder="Not given" value={vals[k]} onChange={(e) => set(k)(e.target.value)} />
            )}
          </Field>
        ))}
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn onClick={save}>Save details</Btn>
      </FormActions>
    </div>
  )
}

export function OrderFacts({ me, orderId, facts, before }: { me: OrderActor; orderId: string; facts: OrderFactsLine; before: DetailValues | null }) {
  const products = useProducts()
  const { openModal, closeModal, toast } = useUi()
  const locked = before && DETAIL_KEYS.every((k) => fieldRefusal(me, orderId, k)) ? (fieldRefusal(me, orderId, 'pr') ?? 'These fields cannot be changed.') : null
  const valueOf = (k: DetailKey): string | null => {
    if (!before) return null
    const v = shown(before[k])
    if (!v) return null
    if (k === 'pr') return products.find((p) => p.id === v)?.n ?? v
    return DATES.includes(k) ? fmtUsDate(v) : v
  }
  const edit = () =>
    before &&
    openModal({
      title: `Edit ${orderId}`,
      body: (
        <SeedEditForm
          me={me}
          orderId={orderId}
          before={before}
          onCancel={closeModal}
          onSaved={() => {
            closeModal()
            toast({ title: 'Details saved', rec: orderId })
          }}
        />
      ),
    })
  return (
    <Card id="details" collapsible defaultOpen={false}>
      <CardHead
        title="Order details"
        actions={
          before ? (
            <Btn size="sm" variant="outline" {...blockedBy(locked)} onClick={edit}>
              Edit details
            </Btn>
          ) : null
        }
      />
      <CardBody>
        <Fields>
          <Field label="Client full name" as="text">
            <span>{facts.clientFull ?? 'Not captured yet'}</span>
          </Field>
          <Field label="County" as="text">
            <span>{facts.county ?? 'Not captured yet'}</span>
          </Field>
          <Field label="With" as="text">
            <span>{facts.holder}</span>
          </Field>
          <Field label="Received" as="text">
            <span>{facts.received}</span>
          </Field>
          {before
            ? ORDER.map((k) => (
                <Field key={k} label={LABEL[k]} as="text" wide={LONG.includes(k)}>
                  <span className={MONO.includes(k) ? 'font-mono' : undefined}>{valueOf(k) ?? 'Not given'}</span>
                </Field>
              ))
            : null}
        </Fields>
      </CardBody>
    </Card>
  )
}
