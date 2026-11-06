import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Card, Label } from '@/shared/ui/Card'
import { Field, Fields, ReadOnly } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { LinkButton } from '@/shared/ui/Button'
import { List, ListItem } from '@/shared/ui/List'
import type { Go } from '@/shared/hooks/useGo'
import { useBook, useProducts } from '@/domain/clients/clientBook'
import type { EditedOrder, OrderEdits, OrderParties } from '@/domain/orders/orders'
import { hh, type OrderPlan } from '@/domain/assignment/sla'
import { usd } from '@/domain/clients/clients.map'
import { istText } from '@/domain/orders/orders.map'
import { fmtDT, isDate, parseUsDate, toIst, TZ, TZ2, usDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { isStatus } from './orderDetail'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { Note } from '@/shared/ui/Layout'
import { Zone } from '@/shared/ui/Zone'
import { cx } from '@/shared/ui/style'

const STAGE_STATE = { unplaced: 'Unplaced', assigned: 'Assigned', in_progress: 'In progress', finished: 'Done' } as const

interface Props {
  o: EditedOrder
  parties: OrderParties
  plan: OrderPlan
  pricing: boolean
  statusKeys: readonly string[]
  statusWhy: string | null
  mayOpenCompany: boolean
  navigate: Go
  field: <K extends keyof OrderEdits>(key: K, value: OrderEdits[K]) => void
  locks: { header: string | null; findings: string | null; product?: string | null }
  statusNote?: string | null
  mayMove: boolean
}

export function OrderDetailsTab({ o, parties, plan, pricing, statusKeys, statusWhy, mayOpenCompany, navigate, field, locks, statusNote = null, mayMove }: Props) {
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
          <Field label="Order no" as="text">
            <ReadOnly>
              <span className="font-mono tabular-nums">{o.id}</span>
            </ReadOnly>
          </Field>
          {srv ? (
            <Field label="Product" as="text">
              <ReadOnly>{serverProduct ? `${serverProduct.code} — ${serverProduct.name}` : o.pr}</ReadOnly>
            </Field>
          ) : (
            <Field
              label="Product"
              hint="Changing the product re-reads the SLA, so the due date and every stage checkpoint move with it."
            >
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
            <Field label="Stage" hint={statusNote ?? 'Use Move at the top of the page; the server checks the move.'}>
              <ReadOnly>{statusName(o.stt, statuses)}</ReadOnly>
            </Field>
          ) : !mayMove ? (
            <Field label="Stage" as="text" hint="Finish the stage at the top of the page to move the order on.">
              <ReadOnly>{statusName(o.stt, statuses)}</ReadOnly>
            </Field>
          ) : (
            <Field label="Stage" hint={statusWhy ?? undefined}>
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
          <Field label="Client" as="text">
            <ReadOnly>{o.cl}</ReadOnly>
          </Field>
          {srv ? (
            <>
              <Field label="Borrower" as="text"><ReadOnly>{absent}</ReadOnly></Field>
              <Field label="Effective date" as="text"><ReadOnly>{absent}</ReadOnly></Field>
              <Field label="Prior effective date" as="text"><ReadOnly>{absent}</ReadOnly></Field>
              <Field label="Parcel ID" as="text"><ReadOnly>{absent}</ReadOnly></Field>
            </>
          ) : (
            <>
          <Field label="Borrower">
              <Input
                field
                placeholder="Not captured yet"
                value={parties.borrower}
                disabled={!!locks.header}
                onChange={(e) => field('bw', e.target.value)}
              />
            </Field>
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
            <Field label="Prior effective date" hint="Update searches run forward from here.">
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
            <Field label="Parcel ID">
              <Input
                field
                mono
                placeholder="Not captured yet"
                value={parties.parcel}
                disabled={!!locks.findings}
                onChange={(e) => field('pi', e.target.value)}
              />
            </Field>
            </>
          )}
          {pricing && !srv ? (
            <Field label="Loan amount">
              <Input
                field
                mono
                placeholder="Not captured yet"
                value={parties.loanAmount}
                disabled={!!locks.header}
              onChange={(e) => field('la', e.target.value)}
              />
            </Field>
          ) : null}
          {srv ? (
            <>
              <Field label="Property address" wide as="text"><ReadOnly>{parties.address}</ReadOnly></Field>
              <Field label="Names run" wide as="text"><ReadOnly>{absent}</ReadOnly></Field>
            </>
          ) : (
            <>
          <Field label="Property address" wide>
              <Input field id="o-ad" value={parties.address} disabled={!!locks.header}
                onChange={(e) => field('ad', e.target.value)} />
            </Field>
            <Field label="Names run" wide>
              <Input
                field
                id="o-nr"
                placeholder="each name indexed separately for judgment and lien"
                value={parties.namesRun}
                disabled={!!locks.findings}
                onChange={(e) => field('nr', e.target.value)}
              />
            </Field>
            </>
          )}
        </Fields>
      </Card>

      <Card padded top={16}>
        <Label>Turnaround</Label>
        <Fields>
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
          <Field label="Due" as="text">
            <ReadOnly>
              <span className={cx('font-mono tabular-nums', o.due < now() && 'text-destructive-strong')}>
                {fmtDT(o.due)} {TZ}
              </span>
            </ReadOnly>
          </Field>
          <Field label="Local time" as="text">
            <ReadOnly>
              <span className="font-mono tabular-nums">
                {srv ? `${istText(srv.dueIso)} ${TZ2}` : `${fmtDT(toIst(o.due))} ${TZ2}`}
              </span>
            </ReadOnly>
          </Field>
        </Fields>
        {o.flag ? (
          <Banner tone="warning" title="Clock paused" margin="14px 0 0">
            {o.flag}
            <div className="mt-1 text-13">Time waiting on the client is not counted against the SLA.</div>
          </Banner>
        ) : null}
      </Card>

      {srv ? (
        <Card padded top={16}>
          <Label>Stage checkpoints</Label>
          <Note margin="6px 0 14px">
            The latest each stage can finish and still leave the rest of the pipeline its time, worked out by the server from the company’s stage budgets and calendar.
          </Note>
          <List>
            {srv.stages.map((r) => (
              <ListItem
                key={r.stage}
                icon={<span className={cx(r.status === 'finished' && 'text-success-strong', 'text-base')}>{r.status === 'finished' ? '✓' : '○'}</span>}
                title={stageName(r.name)}
                detail={r.status === 'finished' ? 'done' : r.checkpoint ? <>by {fmtDT(r.checkpoint)} <Zone z="ET" /></> : 'no checkpoint'}
                right={<span className="font-mono tabular-nums text-13">{STAGE_STATE[r.status]}</span>}
              />
            ))}
          </List>
        </Card>
      ) : (
      <Card padded top={16}>
        <Label>Stage checkpoints</Label>
        <Note margin="6px 0 14px">
          The {plan.slaH}-hour promise divided between the departments. Each row is the latest
          that stage can finish and still leave the rest of the pipeline the time it needs.
        </Note>

        {plan.doomed ? (
          <Banner
            tone="warning"
           
            title="This order cannot be delivered on time"
            margin="0 0 14px"
          >
            The stages still to run need <b>{hh(plan.needs)}</b> of work and{' '}
            {plan.remaining > 0 ? (
              <>
                only <b>{hh(plan.remaining)}</b> remains
              </>
            ) : (
              'the deadline has already passed'
            )}{' '}
            — short by <b>{hh(plan.short)}</b>.
            <div className="mt-1 text-13">
              Tell the client now, or move it to someone who can compress the remaining stages.
              Waiting does not make this better.
            </div>
          </Banner>
        ) : plan.behind ? (
          <Banner
            tone="warning"
           
            title="Behind its internal checkpoint"
            margin="0 0 14px"
          >
            Still deliverable — {hh(plan.remaining)} left against {hh(plan.needs)} of remaining
            work — but the slack is being spent.
          </Banner>
        ) : null}

        <List>
          {plan.rows.map((r) => (
            <ListItem
              key={r.stage}
              icon={
                <span className={cx(r.done ? 'text-success-strong' : r.behind ? 'text-destructive-strong' : r.current ? 'text-warning-strong' : '', 'text-base')}>
                  {r.done ? '✓' : r.behind ? '⚑' : r.current ? '◷' : '○'}
                </span>
              }
              title={stageName(r.stage)}
              detail={
                r.done
                  ? 'done'
                  : r.behind
                    ? <>overdue — should have finished by {fmtDT(r.at)} <Zone z="ET" /></>
                    : r.current
                      ? <>in progress — due by {fmtDT(r.at)} <Zone z="ET" /></>
                      : <>by {fmtDT(r.at)} <Zone z="ET" /></>
              }
              right={
                <span className="font-mono tabular-nums text-13">
                  {r.pct}% · {hh(r.hours)}
                </span>
              }
            />
          ))}
          <ListItem
            icon={<span className="text-base">◔</span>}
            title="Buffer"
            detail={
              plan.doomed || plan.remaining <= 0 ? (
                <span className="text-destructive-strong">Buffer used up — the client deadline is {fmtDT(o.due)} <Zone z="ET" /></span>
              ) : (
                <>{hh((plan.slaH * plan.buffer) / 100)} of slack before the client deadline at {fmtDT(o.due)} <Zone z="ET" /></>
              )
            }
            right={<span className="font-mono tabular-nums text-13">{plan.buffer}%</span>}
          />
        </List>

        <Note top={12}>
          Set under{' '}
          {mayOpenCompany ? (
            <LinkButton
              onClick={() =>
                navigate({
                  to: '/company',
                  search: { tab: 'Turnaround & SLA', sub: 'Stage budgets' },
                })
              }
            >
              Turnaround &amp; SLA → Stage budgets
            </LinkButton>
          ) : (
            'Company → Turnaround & SLA → Stage budgets, by whoever runs the company'
          )}
          .
        </Note>
      </Card>
      )}
    </>
  )
}