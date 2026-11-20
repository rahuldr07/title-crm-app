import { useMemo } from 'react'
import type { County } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { COUNTY_EDITOR, countyName, useCoverage } from '@/domain/counties/counties'
import { lastCheckAge } from '@/domain/counties/links'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { useGo } from '@/shared/hooks/useGo'
import { TZ, daysSince } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Label } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { FixLink } from '@/shared/ui/FixLink'
import { LinkPill } from '@/shared/ui/LinkPill'
import { List, ListItem } from '@/shared/ui/List'
import { Peek } from '@/shared/ui/Peek'
import { useUi } from '@/shared/ui/UiProvider'
import { WebLink } from '@/shared/ui/WebLink'
import { CountyForm } from './forms/CountyForm'

const SHOWN = 4

const sinceText = (since: Date): string => {
  const days = daysSince(since)
  return days ? `for ${days} day${days === 1 ? '' : 's'}` : 'since today'
}

export function CountyPeek({ county, onClose }: { county: County | undefined; onClose: () => void }) {
  const go = useGo()
  const { can } = useSession()
  const { linkTypes, server, manage } = useCoverage()
  const { openModal, closeModal, toast } = useUi()
  const place0 = county ? `${county.n}, ${county.st}` : ''
  const every = can('all')
  const here = useOrdersList(useMemo(() => viewQuery(every ? 'open' : 'mine-now', { filters: { county: [place0] }, limit: 100 }), [place0, every]), { queue: false, grows: false, filtered: false, skip: !county }).rows
  if (!county) return null
  const mayEdit = server ? manage : can(COUNTY_EDITOR)
  const place = `${countyName(county.n, county.st)}, ${county.st}`
  const checked = lastCheckAge()

  const fixLink = (k: string) => {
    const type = linkTypes.find((t) => t.k === k)
    if (!type) return
    openModal({
      title: `${type.n} link — ${place}`,
      body: (
        <FixLink
          county={county}
          type={type}
          onCancel={closeModal}
          onDone={(spec) => {
            closeModal()
            toast(spec)
          }}
        />
      ),
    })
  }

  const edit = () =>
    openModal({
      title: place,
      body: (
        <CountyForm
          county={county}
          onCancel={closeModal}
          onDone={() => {
            closeModal()
            toast({ title: 'County saved', rec: place })
          }}
        />
      ),
    })

  return (
    <Peek
      open
      onOpenChange={(open) => !open && onClose()}
      title={place}
      sub={`${county.idx ? `Index from ${county.idx}` : 'Index searched by hand'} · ${checked ? `checked ${checked}` : 'not yet checked'}`}
      actions={
        mayEdit ? (
          <Btn variant="outline" onClick={edit}>
            Edit county
          </Btn>
        ) : undefined
      }
    >
      {linkTypes.length ? (
        <List>
          {linkTypes.map((t) => {
            const l = county.links[t.k] ?? { u: '', s: 'none' as const }
            const problem = l.s === 'ok' ? '' : [l.err, l.since ? sinceText(l.since) : ''].filter(Boolean).join(' · ')
            return (
              <ListItem
                key={t.k}
                wrap
                title={t.n}
                detail={
                  <>
                    <span className="block wrap-anywhere">{l.u || (mayEdit ? 'No link on file for this county.' : 'No link on file. A lead can add it.')}</span>
                    {problem ? <span className="block text-danger-text">{problem}</span> : null}
                  </>
                }
                right={l.s === 'ok' || !l.u ? null : <LinkPill status={l.s} />}
                below={
                  l.u || mayEdit ? (
                    <div className="flex flex-wrap items-baseline gap-3">
                      {l.u ? (
                        <WebLink row address={l.u} about={`${t.n} for ${county.n}`}>
                          Open
                        </WebLink>
                      ) : null}
                      {mayEdit ? (
                        <Btn variant="outline" size="sm" aria-label={`${l.u ? 'Replace the link' : 'Add a link'}: ${t.n}`} onClick={() => fixLink(t.k)}>
                          {l.u ? 'Replace the link' : 'Add a link'}
                        </Btn>
                      ) : null}
                    </div>
                  ) : undefined
                }
              />
            )
          })}
        </List>
      ) : (
        <p className="m-0 text-13">No link types are set up yet, so this county has no links to show.</p>
      )}

      {here.length ? (
        <div className="mt-(--stack)">
          <Label>{can('all') ? 'Open orders here' : 'Your open orders here'}</Label>
          <List>
            {here.slice(0, SHOWN).map((o) => (
              <ListItem
                key={o.id}
                title={o.prop || 'No address on file'}
                detail={o.id}
                right={<Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone={TZ} />}
                onClick={() => go({ to: '/orders/$orderId', params: { orderId: o.id } })}
              />
            ))}
          </List>
        </div>
      ) : null}
    </Peek>
  )
}
