import { Fragment } from 'react'
import { useStageName } from '@/domain/company/naming'
import { Btn, LinkButton, Press } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import type { Go } from '@/shared/hooks/useGo'
import { ASSIGN_STAGES } from '@/data/org'
import type { County, CountyLink, Tier } from '@/data/types'
import type { PreviewSlot } from '@/domain/assignment/engine'
import { divisorFor, isDefaultRule, minimumFor, type Due, type SlaRule, type TierTerms } from '@/domain/assignment/sla'
import { whoName } from '@/domain/people/roster'
import { LSTATE } from '@/domain/counties/links'
import { useCoverage } from '@/domain/counties/counties'
import { fmtDT, initials, money, toIst, TZ, TZ2 } from '@/shared/lib/format'
import { usd } from '@/domain/clients/clients.map'
import type { PreviewView } from '@/domain/orders/orderPreview.map'
import type { Draft } from './fromMail'
import { Inline, Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'
import { SaveState } from '@/shared/ui/Form'

const NO_LINK: CountyLink = { u: '', s: 'none' }

function AsideLabel({ children }: { children: string }) {
  return (
    <div className="lb mt-5">
      {children}
    </div>
  )
}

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
  const unplaced = ASSIGN_STAGES.filter((s) => preview[s]?.err).length
  const shownDue = live ? live.dueEt : due.at
  const openPerson = (id: string) => navigate({ to: '/staff/$personId', params: { personId: id } })
  return (
    <aside>
      <Card padded className="sticky top-19">
        <Label>Due</Label>
        <div className="mono text-h3 font-semibold">
          {fmtDT(shownDue)}{' '}
          <span className="gr text-label">
            {TZ}
          </span>
        </div>
        <div className="gr mono text-label mt-1">
          {live ? live.dueIst : fmtDT(toIst(due.at))} {TZ2}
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
          <p className="bad text-label mt-1.5" role="status">
            {liveError ?? 'The server could not preview this order.'}
          </p>
        ) : null}

        <AsideLabel>Coverage</AsideLabel>
        {server && live?.county ? (
          <>
            <Inline gap={8}>
              <Chip kind={live.county.healthy ? 'v' : 'r'}>
                {live.county.name}, {live.county.state} on file
              </Chip>
            </Inline>
            {live.county.links.length === 0 ? (
              <p className="warn text-label mt-1.5">No links on file for this county.</p>
            ) : null}
            {live.county.links.map((l) =>
              l.status === 'ok' ? null : (
                <p key={l.kind} className={cx(l.status === 'none' || l.status === 'unchecked' ? 'warn' : 'bad', 'text-label mt-1.5')}>
                  {l.kind}: {LSTATE[l.status][0].toLowerCase()}
                </p>
              ),
            )}
            {live.county.healthy ? (
              <p className="ok text-label mt-1.5">All {live.county.links.length} links working.</p>
            ) : (
              <Btn variant="outline" size="sm" className="mt-2" onClick={() => navigate({ to: '/linkcheck' })}>
                Link monitor
              </Btn>
            )}
          </>
        ) : !f.county ? (
          <Note>
            Enter a county to check.
          </Note>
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
                  className={cx(l.s === 'none' ? 'warn' : 'bad', 'text-label mt-1.5')}
                >
                  {t.n}: {LSTATE[l.s][0].toLowerCase()}
                  {l.err ? ` — ${l.err}` : ''}
                </p>
              )
            })}
            {linkTypes.every((t) => (county.links[t.k] ?? NO_LINK).s === 'ok') ? (
              <p className="ok text-label mt-1.5">
                All four links working.
              </p>
            ) : (
              <Btn
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => navigate({ to: '/linkcheck' })}
              >
                Link monitor
              </Btn>
            )}
          </>
        ) : (
          <>
            <div>
              <Chip kind="d">Not on file</Chip>
            </div>
            <Note size="label" top={7}>
              {f.county}, {f.st} is not in your county record. You can still place the order — the
              searcher will be working without the links.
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

        <AsideLabel>Who would pick it up</AsideLabel>
        {server ? (
          live ? (
            <>
              {live.who.map((w) => (
                <Inline key={w.stage} gap={8} className="py-1 px-0 text-small">
                  <span className="gr w-20.5 flex-none">{w.stage}</span>
                  {w.name ? <span>{w.name}</span> : <span className="bad">— {w.why ?? 'nobody can take it'}</span>}
                </Inline>
              ))}
              {live.unplaced ? (
                <p className="warn text-label mt-2">
                  {live.unplaced} stage{live.unplaced === 1 ? '' : 's'} would land in the exception queue.
                </p>
              ) : (
                <Note size="label" top={7}>
                  Applying today’s rules and current load. The server places them when you create the order.
                </Note>
              )}
            </>
          ) : (
            <Note size="label" top={7}>
              {liveState === 'failed' ? 'The server could not predict who would pick it up.' : 'Asking the server who would pick it up.'}
            </Note>
          )
        ) : (
          <>
            {ASSIGN_STAGES.map((s) => {
              const a = preview[s]
              const who = a?.who
              return (
                <Inline key={s} gap={8} className="py-1 px-0 text-small">
                  <span className="gr w-20.5 flex-none">
                    {stageName(s)}
                  </span>
                  {who ? (
                    <>
                      <Press
                        className="ava size-5.5 text-mini"
                        title="Open profile"
                        onClick={() => openPerson(who)}
                      >
                        {initials(whoName(who))}
                      </Press>
                      <LinkButton onClick={() => openPerson(who)}>{whoName(who)}</LinkButton>
                    </>
                  ) : (
                    <span className="bad">— {a?.err}</span>
                  )}
                </Inline>
              )
            })}
            {unplaced ? (
              <p className="warn text-label mt-2">
                {unplaced} stage{unplaced === 1 ? '' : 's'} would land in the exception queue.
              </p>
            ) : (
              <Note size="label" top={7}>
                Applying today’s rules and current load. It commits when you create the order.
              </Note>
            )}
          </>
        )}

        {pricing && server ? (
          <>
            <AsideLabel>Price</AsideLabel>
            {live && live.lines.length ? (
              <dl className="kv text-small">
                {live.lines.map((l) => (
                  <Fragment key={l.label}>
                    <dt className={l.label === 'Total' ? 'font-semibold' : undefined}>{l.label}</dt>
                    <dd className={cx('mono', l.label === 'Total' && 'font-semibold')}>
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
          </>
        ) : null}
        {pricing && !server ? (
          <>
            <AsideLabel>Price</AsideLabel>
            <dl className="kv text-small">
              <dt>{productId}</dt>
              <dd className="mono">{money(productFee)}</dd>
              {tier.up ? (
                <>
                  <dt>{tier.n}</dt>
                  <dd className="mono">+{money(tier.up)}</dd>
                </>
              ) : null}
              <dt className="font-semibold">Total</dt>
              <dd className="mono font-semibold">
                {money(fee)}
              </dd>
            </dl>
          </>
        ) : null}

        <Btn submit busy={working} className="w-full mt-4.5">
          Create order
        </Btn>
        <Btn
          variant="outline"
          className="w-full mt-2"
          onClick={() => navigate({ to: '/orders' })}
        >
          Cancel
        </Btn>
        <SaveState zone={TZ} className="mt-2.5 text-center" />
      </Card>
    </aside>
  )
}
