import { Fragment } from 'react'
import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Zone } from '@/shared/ui/Zone'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import type { Go } from '@/shared/hooks/useGo'
import { ASSIGN_STAGES } from '@/data/org'
import type { County, CountyLink, Tier } from '@/data/types'
import type { PreviewSlot } from '@/domain/assignment/engine'
import { divisorFor, isDefaultRule, minimumFor, type Due, type SlaRule, type TierTerms } from '@/domain/assignment/sla'
import { whoName } from '@/domain/people/roster'
import { LSTATE } from '@/domain/counties/links'
import { useCoverage } from '@/domain/counties/counties'
import { fmtDT, money, toIst } from '@/shared/lib/format'
import { usd } from '@/domain/clients/clients.map'
import type { PreviewView } from '@/domain/orders/orderPreview.map'
import type { Draft } from '@/domain/orders/orderFromDraft'
import { Inline, Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

const TIGHT = { paddingBottom: 0 }

const NO_LINK: CountyLink = { u: '', s: 'none' }

const toneOf = (state: string): string => (state === 'none' || state === 'unchecked' ? 'text-warning-text' : 'text-danger-text')

interface Props {
  f: Draft
  due: Due
  terms: TierTerms | undefined
  sla: SlaRule
  tier: Tier
  productId: string
  productFee: number
  fee: number
  county: County | undefined
  preview: Record<string, PreviewSlot>
  pricing: boolean
  server: boolean
  working: boolean
  navigate: Go
  live: PreviewView | null
  liveState: 'off' | 'loading' | 'ready' | 'failed'
  liveError: string | null
}

export function NewOrderAside({
  f,
  due,
  terms,
  sla,
  tier,
  productId,
  productFee,
  fee,
  county,
  preview,
  pricing,
  server,
  working,
  navigate,
  live,
  liveState,
  liveError,
}: Props) {
  const { linkTypes } = useCoverage()
  const stageName = useStageName()
  const shownDue = live ? live.dueEt : due.at
  const openPerson = (id: string) => navigate({ to: '/people/$personId', params: { personId: id } })
  return (
    <aside className="sticky top-19">
      <Card>
        <CardHead title="Due" />
        <CardBody style={TIGHT}>
          <div className="tabular-nums text-lg font-semibold">
            {fmtDT(shownDue)} <Zone z="ET" />
          </div>
          <div className="tf-muted tabular-nums text-13 mt-1">
            {live ? live.dueIst : fmtDT(toIst(due.at))} <Zone z="IST" />
          </div>
          {live ? (
            <Note size="label" top={8}>
              {live.hours}h of working time from receipt, set by the server
              {live.hours !== live.promiseHours ? ` (${live.promiseHours}h promised, ${tier.n.toLowerCase()} shortens it)` : ''}.
            </Note>
          ) : (
            <Note size="label" top={8}>
              {due.h}h from now{server ? ' (a preview, the server sets the real due date)' : ''} —{' '}
              {isDefaultRule(sla)
                ? `the ${due.base}h default for ${productId}`
                : `${sla.cl} × ${sla.pr} is ${due.base}h`}
              {tier.mult !== 1 ? `, ${tier.n.toLowerCase()} at ÷${divisorFor(tier.id, terms)}` : ''}
              {tier.mult !== 1 && due.h > Math.floor(due.base / divisorFor(tier.id, terms) + 0.5) ? `, held at the ${minimumFor(tier.id, terms)}h minimum` : ''}.
            </Note>
          )}
          {server && !live && liveState === 'loading' ? (
            <Note size="label" top={4}>
              Asking the server for the due date.
            </Note>
          ) : null}
          {server && liveState === 'failed' ? (
            <p className="text-danger-text text-13 mt-1.5" role="status">
              {liveError ?? 'The server could not preview this order.'}
            </p>
          ) : null}
        </CardBody>

        <CardHead title="Coverage" />
        <CardBody style={f.county || pricing ? TIGHT : {}}>
          {server && live?.county ? (
            <>
              <Inline gap={8}>
                <Chip kind={live.county.healthy ? 'v' : 'r'}>
                  {live.county.name}, {live.county.state} on file
                </Chip>
              </Inline>
              {live.county.links.length === 0 ? (
                <p className="text-warning-text text-13 mt-1.5">No links on file for this county.</p>
              ) : null}
              {live.county.links.map((l) =>
                l.status === 'ok' ? null : (
                  <p key={l.kind} className={cx(toneOf(l.status), 'text-13 mt-1.5')}>
                    {l.kind}: {LSTATE[l.status][0].toLowerCase()}
                  </p>
                ),
              )}
              {live.county.healthy ? (
                <p className="text-success-text text-13 mt-1.5">All {live.county.links.length} links working.</p>
              ) : (
                <Btn variant="outline" size="sm" className="mt-2" onClick={() => navigate({ to: '/counties', search: { f: 'bad' } })}>
                  Broken links
                </Btn>
              )}
            </>
          ) : !f.county ? (
            <Note>Pick a county to check its links and who would pick it up.</Note>
          ) : county ? (
            <>
              <Inline gap={8}>
                <Chip kind={county.idx ? 'v' : 'r'}>
                  {county.idx ? `Recorder online ${county.idx}` : 'Recorder manual'}
                </Chip>
              </Inline>
              {linkTypes.map((t) => {
                const l = county.links[t.k] ?? NO_LINK
                if (l.s === 'ok') return null
                return (
                  <p
                    key={t.k}
                    className={cx(toneOf(l.s), 'text-13 mt-1.5')}
                  >
                    {t.n}: {LSTATE[l.s][0].toLowerCase()}
                    {l.err ? ` — ${l.err}` : ''}
                  </p>
                )
              })}
              {linkTypes.every((t) => (county.links[t.k] ?? NO_LINK).s === 'ok') ? (
                <p className="text-success-text text-13 mt-1.5">
                  All four links working.
                </p>
              ) : (
                <Btn
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => navigate({ to: '/counties', search: { c: `${county.st}-${county.n}` } })}
                >
                  County links
                </Btn>
              )}
            </>
          ) : (
            <>
              <div>
                <Chip kind="d">Not on file</Chip>
              </div>
              <Note size="label" top={7}>
                Not in your county record; the searcher works without links.
              </Note>
              <Btn
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => navigate({ to: '/counties' })}
              >
                Add the county
              </Btn>
            </>
          )}
        </CardBody>

        {f.county ? (
          <>
            <CardHead title="Who would pick it up" />
            <CardBody style={pricing ? TIGHT : {}}>
              {server ? (
                live ? (
                  <>
                    {live.who.map((w) =>
                      w.name ? (
                        <Inline key={w.stage} gap={8} className="py-1 px-0 text-13">
                          <span className="w-20.5 flex-none">{w.stage}</span>
                          <span>{w.name}</span>
                        </Inline>
                      ) : null,
                    )}
                    <Waiting
                      rows={live.who.filter((w) => !w.name).map((w) => [w.stage, w.why ?? 'nobody can take it'])}
                      onCapacity={() => navigate({ to: '/team', search: { part: 'assign', tab: 'Capacity' } })}
                      note="Applying today’s rules and current load. The server places them when you create the order."
                    />
                  </>
                ) : (
                  <Note size="label" top={7}>
                    {liveState === 'failed' ? 'The server could not predict who would pick it up.' : 'Asking the server who would pick it up.'}
                  </Note>
                )
              ) : (
                <>
                  {ASSIGN_STAGES.map((s) => {
                    const who = preview[s]?.who
                    return who ? (
                      <Inline key={s} gap={8} className="py-1 px-0 text-13">
                        <span className="w-20.5 flex-none">{stageName(s)}</span>
                        <Avatar small name={whoName(who)} title="Open profile" onClick={() => openPerson(who)} />
                        <LinkButton onClick={() => openPerson(who)}>{whoName(who)}</LinkButton>
                      </Inline>
                    ) : null
                  })}
                  <Waiting
                    rows={ASSIGN_STAGES.filter((s) => !preview[s]?.who).map((s) => [stageName(s), preview[s]?.err ?? 'nobody can take it'])}
                    onCapacity={() => navigate({ to: '/team', search: { part: 'assign', tab: 'Capacity' } })}
                    note="Applying today’s rules and current load. It commits when you create the order."
                  />
                </>
              )}
            </CardBody>
          </>
        ) : null}

        {pricing && server ? (
          <>
            <CardHead title="Price" />
            <CardBody>
              {live && live.lines.length ? (
                <dl className="tf-kv text-13">
                  {live.lines.map((l) => (
                    <Fragment key={l.label}>
                      <dt className={l.label === 'Total' ? 'font-semibold' : undefined}>{l.label}</dt>
                      <dd className={cx('font-mono tabular-nums', l.label === 'Total' && 'font-semibold')}>
                        {l.label === 'Surcharge' || l.label.endsWith('surcharge') ? '+' : ''}
                        {usd(l.amount)}
                      </dd>
                    </Fragment>
                  ))}
                </dl>
              ) : (
                <Note size="label" top={7}>
                  {liveState === 'failed' ? 'The server could not price this order.' : 'Asking the server for the price.'}
                </Note>
              )}
            </CardBody>
          </>
        ) : null}
        {pricing && !server ? (
          <>
            <CardHead title="Price" />
            <CardBody>
              <dl className="tf-kv text-13">
                <dt>{productId}</dt>
                <dd className="font-mono tabular-nums">{money(productFee)}</dd>
                {tier.up ? (
                  <>
                    <dt>{tier.n}</dt>
                    <dd className="font-mono tabular-nums">+{money(tier.up)}</dd>
                  </>
                ) : null}
                <dt className="font-semibold">Total</dt>
                <dd className="font-mono tabular-nums font-semibold">
                  {money(fee)}
                </dd>
              </dl>
            </CardBody>
          </>
        ) : null}
      </Card>
      <Btn submit busy={working} className="mt-4 w-full max-[1079px]:hidden">
        Create order
      </Btn>
    </aside>
  )
}

function Waiting({ rows, onCapacity, note }: { rows: [string, string][]; onCapacity: () => void; note: string }) {
  if (!rows.length) return <Note size="label" top={7}>{note}</Note>
  const why = new Map<string, string[]>()
  for (const [stage, reason] of rows) why.set(reason, [...(why.get(reason) ?? []), stage])
  return (
    <>
      {[...why].map(([reason, stages]) => (
        <p key={reason} className="m-0 mt-1.5 text-13">
          Nobody free in {stages.join(', ')}: {reason === 'everyone at their target' ? 'everyone is at their daily target' : reason}.
        </p>
      ))}
      <p className="m-0 mt-2 text-13 text-warning-text">
        {rows.length} stage{rows.length === 1 ? '' : 's'} would wait in Exceptions.{' '}
        <LinkButton onClick={onCapacity}>Capacity →</LinkButton>
      </p>
    </>
  )
}
