import { useCoverage } from '@/domain/counties/counties'
import type { Found } from '@/domain/search/search'
import { countyId } from '@/features/reference/counties/counties'
import { WebLink } from '@/shared/ui/WebLink'
import type { PaletteItem } from '@/shared/ui/Palette'
import { orderNumberOf, type Act } from './actions'
import { Acts, OrderPreview } from './OrderPreview'

const TYPES = [
  ['A name', 'buyer, seller, client, lender or a colleague'],
  ['A number', 'order number, client’s file number, parcel, dashes or not'],
  ['A place', 'street, city, county'],
  ['Plain words', 'rush · late · due today · last tuesday · @uma · mine'],
  ['A wish', '“apply for leave”, “dark mode”, “late mark”'],
]

function Sites({ id }: { id: string }) {
  const { counties, linkTypes } = useCoverage()
  const county = counties.find((c) => c.id === id || countyId(c) === id)
  const sites = linkTypes.flatMap((t) => (county?.links[t.k]?.u ? [<li key={t.k}><WebLink address={county.links[t.k]?.u ?? ''}>{t.n}</WebLink></li>] : []))
  return sites.length ? <ul className="tf-search__sites">{sites}</ul> : null
}

const itemOf = (key: string, found: Found | null, local: readonly PaletteItem[]): { label: string; hint: string; sub?: string | undefined } | undefined =>
  [found?.people, found?.clients, found?.counties, found?.invoices].flatMap((g) => g?.hits ?? []).find((h) => h.key === key) ?? local.find((i) => i.key === key)

export function Preview({ itemKey, found, local, acts, onAct }: { itemKey: string | null; found: Found | null; local: readonly PaletteItem[]; acts: Act[]; onAct: (a: Act) => void }) {
  if (!itemKey)
    return (
      <>
        <h3 className="tf-search__pane-title">What you can type</h3>
        <dl className="tf-kv">
          {TYPES.map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="tf-search__quiet">Results show only what you are allowed to open.</p>
      </>
    )
  const number = orderNumberOf(itemKey)
  if (number) {
    const hit = found?.orders?.hits.find((h) => h.key === itemKey)
    return <OrderPreview hit={{ number, ...(hit?.uuid ? { uuid: hit.uuid } : {}), ...(hit?.countyId ? { countyId: hit.countyId } : {}) }} acts={acts} onAct={onAct} />
  }
  const item = itemOf(itemKey, found, local)
  if (!item) return null
  const county = itemKey.startsWith('/counties?c=') ? itemKey.slice('/counties?c='.length) : null
  const personal = itemKey.startsWith('/people/') && !acts.length
  return (
    <>
      <h3 className="tf-search__pane-title">{item.label}</h3>
      <p className="tf-search__quiet">{item.hint}</p>
      {item.sub && !personal ? <p>{item.sub}</p> : null}
      {county ? <Sites id={county} /> : null}
      <Acts acts={acts} onAct={onAct} />
    </>
  )
}
