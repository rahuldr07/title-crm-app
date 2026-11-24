import { useCoverage } from '@/domain/counties/counties'
import type { Found } from '@/domain/search/search'
import { countyId } from '@/features/reference/counties/counties'
import { WebLink } from '@/shared/ui/WebLink'
import type { PaletteItem } from '@/shared/ui/Palette'
import { KeyValues } from '@/shared/ui/DetailList'
import { countyKeyOf, itemOf, orderNumberOf, sitesOf, withheldOf, type Act } from './actions'
import { Acts, OrderPreview } from './OrderPreview'

const TYPES: [string, string][] = [
  ['A name', 'buyer, seller, client, lender or a colleague'],
  ['A number', 'order number, client’s file number, parcel, dashes or not'],
  ['A place', 'street, city, county'],
  ['Plain words', 'rush · late · due today · last tuesday · @uma · mine'],
  ['A wish', '“apply for leave”, “dark mode”, “late mark”'],
]

function Sites({ id }: { id: string }) {
  const { counties, linkTypes } = useCoverage()
  const sites = sitesOf(counties.find((c) => c.id === id || countyId(c) === id), linkTypes)
  return sites.length ? (
    <ul className="tf-search__sites">
      {sites.map((s) => (
        <li key={s.key}>
          <WebLink address={s.address}>{s.name}</WebLink>
        </li>
      ))}
    </ul>
  ) : null
}

export function Preview({ itemKey, found, local, acts, onAct }: { itemKey: string | null; found: Found | null; local: readonly PaletteItem[]; acts: Act[]; onAct: (a: Act) => void }) {
  if (!itemKey)
    return (
      <>
        <h3 className="tf-search__pane-title">What you can type</h3>
        <KeyValues rows={TYPES} />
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
  const county = countyKeyOf(itemKey)
  return (
    <>
      <h3 className="tf-search__pane-title">{item.label}</h3>
      <p className="tf-search__quiet">{item.hint}</p>
      {item.sub && !withheldOf(itemKey, acts) ? <p>{item.sub}</p> : null}
      {county ? <Sites id={county} /> : null}
      <Acts acts={acts} onAct={onAct} />
    </>
  )
}
