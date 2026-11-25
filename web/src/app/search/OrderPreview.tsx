import type { ReactNode } from 'react'
import { useProducts } from '@/domain/clients/clientBook'
import { useStatuses } from '@/domain/company/statuses'
import { useCoverage } from '@/domain/counties/counties'
import { useOrderBook } from '@/domain/orders/orderBook'
import { deliveryOf, orderState, standingOf } from '@/domain/orders/orderState'
import { orderById } from '@/domain/orders/orders'
import { useOrderDetail } from '@/domain/orders/useOrdersServer'
import { trackSteps } from '@/features/production/orders/detail/trackSteps'
import { useDebounced } from '@/shared/hooks/useDebounced'
import { fmtDate } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Chip, Due } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Track } from '@/shared/ui/Track'
import { WebLink } from '@/shared/ui/WebLink'
import { assigneeOf, countyOf, holderOf, sitesOf, type Act } from './actions'

const SETTLE_MS = 150

export function Acts({ acts, onAct }: { acts: readonly Act[]; onAct: (a: Act) => void }) {
  return acts.length ? (
    <div className="tf-search__acts">
      {acts.map((a, i) => (
        <Btn key={a.label} size="sm" variant={i ? 'outline' : 'primary'} onClick={() => onAct(a)}>
          {a.label}
        </Btn>
      ))}
    </div>
  ) : null
}

export function OrderPreview({ hit, acts, onAct }: { hit: { number: string; uuid?: string; countyId?: string }; acts: readonly Act[]; onAct: (a: Act) => void }) {
  const settled = useDebounced(hit.number, SETTLE_MS) === hit.number
  const detail = useOrderDetail(settled ? hit.uuid : undefined, false)
  useOrderBook()
  const statuses = useStatuses()
  const products = useProducts()
  const { counties, linkTypes } = useCoverage()
  const o = orderById(hit.number)
  if (!o) return <p className="tf-search__quiet">{detail.failed ? 'This order’s details could not be read.' : 'Reading the order…'}</p>
  const county = countyOf(counties, o, hit.countyId)
  const sites = sitesOf(county, linkTypes).map((s) => (
    <WebLink key={s.key} address={s.address}>
      {s.name}
    </WebLink>
  ))
  const rows: [string, ReactNode][] = [
    ['Property', o.prop],
    ['County', [o.co, o.st].filter(Boolean).join(', ')],
    ['Parcel', o.parcel ?? ''],
    ['Buyers', o.buyer ?? ''],
    ['Sellers', o.seller ?? ''],
    ['Product', products.find((p) => p.id === o.pr)?.n ?? o.pr],
    ['With', holderOf(o)],
    ['Received', fmtDate(o.recv)],
    ['Record sites', sites.length ? <span className="tf-search__sites">{sites}</span> : ''],
  ]
  return (
    <>
      <h3 className="tf-search__pane-title">{o.id}</h3>
      <p className="tf-search__quiet">{[o.cl, o.ref].filter(Boolean).join(' · ')}</p>
      <div className="tf-search__pane-pills">
        {o.tier === 'rush' ? (
          <Chip kind="d" plain>
            Rush
          </Chip>
        ) : null}
        <Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone="ET" />
      </div>
      <Acts acts={acts} onAct={onAct} />
      <Track label="Stages" steps={trackSteps(o.stt, !!o.done, orderState(o), statuses, o.a, (id) => assigneeOf(o, id))} />
      <KeyValues rows={rows.filter(([, v]) => v !== '')} />
      {o.instr ? (
        <>
          <p className="tf-search__quiet">Client’s instructions</p>
          <p>{o.instr}</p>
        </>
      ) : null}
    </>
  )
}
