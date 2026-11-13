import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Field, Fields, ReadOnly } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { LinkButton } from '@/shared/ui/Button'
import type { Go } from '@/shared/hooks/useGo'
import { useBook, useProducts } from '@/domain/clients/clientBook'
import type { EditedOrder, OrderEdits, OrderParties } from '@/domain/orders/orders'
import { hh, type OrderPlan } from '@/domain/assignment/sla'
import { usd } from '@/domain/clients/clients.map'
import { fmtDT, isDate, parseUsDate, TZ, usDate } from '@/shared/lib/format'
import { isStatus } from './orderDetail'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { Note } from '@/shared/ui/Layout'

const STAGE_STATE = { unplaced: 'Unplaced', assigned: 'Assigned', in_progress: 'In progress', finished: 'Done' } as const

interface Props {
  o: EditedOrder
  parties: OrderParties
  plan: OrderPlan
  pricing: boolean
  statusKeys: readonly string[]
  mayOpenCompany: boolean
  navigate: Go
  field: <K extends keyof OrderEdits>(key: K, value: OrderEdits[K]) => void
  locks: { header: string | null; findings: string | null; product?: string | null }
  statusNote?: string | null
  mayMove: boolean
}

export function OrderDetailsTab({ o, parties, plan, pricing, statusKeys, mayOpenCompany, navigate, field, locks, statusNote = null, mayMove }: Props) {
  const sla = plan.rule
  const srv = o.srv
  const products = useProducts()
  const book = useBook()
  const serverProduct = srv ? book.products.find((p) => p.id === srv.productId) : undefined
  const absent = <span className="tf-muted">not on the server yet</span>
  const statuses = useStatuses()
  const stageName = useStageName()
  return (
    <>
      <Card padded>
        <Label>Order</Label>
        {locks.header || locks.findings ? (
          <Banner tone="info" margin="0 0 14px">
            {[...new Set([locks.header, locks.findings].filter(Boolean))].join(' ')}
          </Banner>
        ) : null}
        <Fields>
          {srv ? (
            <Field label="Product" as="text">
              <ReadOnly>{serverProduct ? `${serverProduct.code} — ${serverProduct.name}` : o.pr}</ReadOnly>
            </Field>
          ) : (
            <Field label="Product" hint="Moves the due date with it.">
              <Select
                field
                value={o.pr}
                disabled={!!(locks.header ?? locks.product)}
                why={locks.header ? undefined : (locks.product ?? undefined)}
                onChange={(v) => field('pr', v)}
                options={products.map((p) => [p.id, `${p.id} — ${p.n}`] as const)}
              />
            </Field>
          )}
          {srv ? (
            <Field label="Stage" hint={statusNote ?? 'Use Move above.'}>
              <ReadOnly>{statusName(o.stt, statuses)}</ReadOnly>
            </Field>
          ) : !mayMove ? (
            <Field label="Stage" as="text" hint="Finish your stage above to move it on.">
              <ReadOnly>{statusName(o.stt, statuses)}</ReadOnly>
            </Field>
          ) : (
            <Field label="Stage">
              <Select<string>
                field
                value={o.stt}
                onChange={(next) => {
                  if (isStatus(next)) field('stt', next)
                }}
                options={statuses.filter(([k]) => k === o.stt || statusKeys.includes(k)).map(([k]) => [k, statusName(k, statuses)] as const)}
              />
            </Field>
          )}
          {pricing && srv ? (
            <Field label="Fee" as="text">
              <ReadOnly>
                <span className="font-mono tabular-nums">{srv.feeText === null ? 'not priced' : usd(srv.feeText)}</span>
              </ReadOnly>
            </Field>
          ) : null}
          <Field label="Received" as="text">
            <ReadOnly>
              <span className="font-mono tabular-nums">
                {fmtDT(o.recv)} {TZ}
              </span>
            </ReadOnly>
          </Field>
          <Field label="SLA applied" as="text">
            <ReadOnly>
              {srv
                ? `${srv.promiseHours}h promise${srv.tier === 'standard' ? '' : `, ${srv.tier} turnaround ${srv.turnaroundHours}h`}`
                : `${sla.cl} × ${sla.pr} — ${sla.h}h`}
            </ReadOnly>
          </Field>
        </Fields>
      </Card>

      <Card padded top={16}>
        <Label>Property and parties</Label>
        {srv ? (
          <Fields>
            <Field label="Property address" wide as="text"><ReadOnly>{parties.address}</ReadOnly></Field>
            <Field label="Borrower" as="text"><ReadOnly>{absent}</ReadOnly></Field>
            <Field label="Parcel ID" as="text"><ReadOnly>{absent}</ReadOnly></Field>
          </Fields>
        ) : (
          <Fields>
            <Field label="Property address" wide>
              <Input field id="o-ad" value={parties.address} disabled={!!locks.header} onChange={(e) => field('ad', e.target.value)} />
            </Field>
            <Field label="Borrower">
              <Input field placeholder="Not captured yet" value={parties.borrower} disabled={!!locks.header} onChange={(e) => field('bw', e.target.value)} />
            </Field>
            <Field label="Parcel ID">
              <Input field mono placeholder="Not captured yet" value={parties.parcel} disabled={!!locks.findings} onChange={(e) => field('pi', e.target.value)} />
            </Field>
            {pricing ? (
              <Field label="Loan amount">
                <Input field mono placeholder="Not captured yet" value={parties.loanAmount} disabled={!!locks.header} onChange={(e) => field('la', e.target.value)} />
              </Field>
            ) : null}
          </Fields>
        )}
      </Card>

      <Card padded top={16}>
        <Label>Search findings</Label>
        {srv ? (
          <Fields>
            <Field label="Effective date" as="text"><ReadOnly>{absent}</ReadOnly></Field>
            <Field label="Prior effective date" as="text"><ReadOnly>{absent}</ReadOnly></Field>
            <Field label="Names run" as="text"><ReadOnly>{absent}</ReadOnly></Field>
          </Fields>
        ) : (
          <Fields>
            <Field label="Effective date">
              <DatePicker
                field
                zone={TZ}
                placeholder="Not captured yet"
                value={parties.effective ? parseUsDate(parties.effective) : null}
                disabled={!!locks.findings}
                onChange={(d) => {
                  if (!d || isDate(d)) field('ef', d ? usDate(d) : '')
                }}
              />
            </Field>
            <Field label="Prior effective date">
              <DatePicker
                field
                zone={TZ}
                placeholder="Not captured yet"
                value={parties.priorEffective ? parseUsDate(parties.priorEffective) : null}
                disabled={!!locks.findings}
                onChange={(d) => {
                  if (!d || isDate(d)) field('oe', d ? usDate(d) : '')
                }}
              />
            </Field>
            <Field label="Names run">
              <Input field id="o-nr" placeholder="Not captured yet" value={parties.namesRun} disabled={!!locks.findings} onChange={(e) => field('nr', e.target.value)} />
            </Field>
          </Fields>
        )}
      </Card>

      {o.flag ? (
        <Banner tone="warning" title="Clock paused" top={16} bottom={0}>
          {o.flag}
        </Banner>
      ) : null}

      <Card top={16}>
        <CardHead title={srv ? 'Stage checkpoints' : `Stage checkpoints · ${plan.slaH}h promise`} />
        {srv || o.done ? null : plan.doomed ? (
          <Banner tone="warning" title="Cannot be delivered on time" margin="14px">
            Needs <b>{hh(plan.needs)}</b>, {plan.remaining > 0 ? <><b>{hh(plan.remaining)}</b> left</> : 'deadline passed'}, short by <b>{hh(plan.short)}</b>. Tell the client, or move it to someone faster.
          </Banner>
        ) : plan.behind ? (
          <Banner tone="warning" title="Behind its checkpoint" margin="14px">
            Still deliverable: {hh(plan.remaining)} left for {hh(plan.needs)} of work.
          </Banner>
        ) : null}
        {srv ? (
          <DataTable
            frame={false}
            noun="stage checkpoints"
            mobile="cards"
            emptyText="No stage checkpoints."
            min={420}
            cols={[{ l: 'Stage', f: 1, sort: false, card: 'primary' }, { l: `Checkpoint (${TZ})`, w: 200, sort: false, card: 'secondary' }, { l: 'Status', w: 130, sort: false, card: 'secondary' }]}
            rows={srv.stages.map((r) => ({
              id: r.stage,
              c: [
                { v: stageName(r.name) },
                { v: r.checkpoint ? fmtDT(r.checkpoint) : '—', mono: true },
                { v: STAGE_STATE[r.status], chip: r.status === 'finished' ? 'v' : r.status === 'in_progress' ? 'b' : 'n' },
              ],
            }))}
          />
        ) : (
          <DataTable
            frame={false}
            noun="stage checkpoints"
            mobile="cards"
            emptyText="No stage checkpoints."
            min={520}
            cols={[
              { l: 'Stage', f: 1, sort: false, card: 'primary' },
              { l: `Checkpoint (${TZ})`, w: 200, sort: false, card: 'secondary' },
              { l: 'Share', w: 80, num: true, sort: false },
              { l: 'Budget', w: 110, num: true, sort: false },
              { l: 'Status', w: 130, sort: false, card: 'secondary' },
            ]}
            rows={[
              ...plan.rows.map((r) => ({
                id: r.stage,
                c: [
                  { v: stageName(r.stage) },
                  { v: fmtDT(r.at), mono: true },
                  { v: `${r.pct}%`, mono: true },
                  { v: hh(r.hours), mono: true },
                  { v: r.done ? 'Done' : r.behind ? 'Overdue' : r.current ? 'In progress' : 'To come', chip: r.done ? 'v' : r.behind ? 'd' : r.current ? 'b' : 'n' } as const,
                ],
              })),
              ...(o.done
                ? []
                : [
                    {
                      id: 'buffer',
                      c: [
                        { v: 'Buffer', s: 'Slack kept back for the unexpected' },
                        { v: '—' },
                        { v: `${plan.buffer}%`, mono: true },
                        { v: hh((plan.slaH * plan.buffer) / 100), mono: true },
                        plan.doomed || plan.remaining <= 0 ? ({ v: 'Used up', chip: 'd' } as const) : ({ v: 'Available', chip: 'n' } as const),
                      ],
                    },
                  ]),
            ]}
          />
        )}
        {mayOpenCompany && !srv ? (
          <Note margin="12px 16px">
            <LinkButton onClick={() => navigate({ to: '/company', search: { tab: 'Turnaround & SLA', sub: 'Stage budgets' } })}>Stage budgets</LinkButton>
          </Note>
        ) : null}
      </Card>
    </>
  )
}