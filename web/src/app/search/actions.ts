import type { County, LinkType, Order } from '@/data/types'
import { curStageOf } from '@/domain/assignment/sla'
import { countyId, currentCounties } from '@/domain/counties/counties'
import { orderById } from '@/domain/orders/orders'
import { whoName } from '@/domain/people/roster'
import type { Found } from '@/domain/search/search'
import type { PaletteItem } from '@/shared/ui/Palette'
import { actionOf, type Go } from './localSearch'

export type Act = { label: string; go: Go } | { label: string; copy: string; what: string }

export interface Who {
  assign: boolean
  people: boolean
  lead: boolean
}

const ORDER = /^\/orders\/(?!inbox$|new$)([^/?]+)$/
const PERSON = /^\/people\/([^/]+)$/
const PROSPECT = /^\/clients\/prospects\//

export const orderNumberOf = (key: string): string | undefined => ORDER.exec(key)?.[1]

export const whoMay = (account: { capabilities: readonly string[] } | null, can: (key: string) => boolean): Who => ({
  assign: account ? ['assign.view', 'assign.manage'].every((c) => account.capabilities.includes(c)) : can('assign'),
  people: can('people'),
  lead: can('all'),
})

export const countyOf = (counties: readonly County[], o: Order | undefined, id: string | undefined): County | undefined =>
  (id ? counties.find((c) => c.id === id) : undefined) ?? (o ? counties.find((c) => c.n === o.co && c.st === o.st) : undefined)

function orderActs(number: string, hit: NonNullable<Found['orders']>['hits'][number] | undefined, who: Who): Act[] {
  const o = orderById(number)
  const params = { orderId: number }
  const county = countyOf(currentCounties(), o, hit?.countyId)
  const address = hit ? hit.title.split(' · ').slice(1).join(' · ') : (o?.prop ?? '')
  const closed = !!o && (!!o.done || o.stt === 'canc' || o.srv?.code === 'canceled')
  const placed = !!o && (o.srv ? o.srv.stages.some((s) => s.assignee) : Object.keys(o.a).length > 0)
  return [
    { label: 'Open order', go: { to: '/orders/$orderId', params } },
    { label: 'Client’s form', go: { to: '/orders/$orderId/form', params } },
    ...(address ? [{ label: 'Copy address', copy: address, what: 'address' }] : []),
    ...(county ? [{ label: 'County websites', go: { to: '/counties', search: { c: countyId(county) } } }] : []),
    ...(o && who.assign && !closed ? [{ label: placed ? 'Reassign' : 'Assign', go: { to: '/orders/$orderId', params, search: { tab: 'assignment' } } }] : []),
  ]
}

export function actsOf(key: string, found: Found | null, local: readonly PaletteItem[], who: Who): Act[] {
  const number = orderNumberOf(key)
  if (number) return orderActs(number, found?.orders?.hits.find((h) => h.key === key), who)
  if (local.find((i) => i.key === key)?.locked) return []
  const open = actionOf(key) ?? { to: key }
  const person = PERSON.exec(key)
  if (person) {
    const account = found?.people?.hits.find((h) => h.key === key)?.account
    return who.people ? [{ label: 'Open profile', go: open }, ...(who.lead && account ? [{ label: 'Their orders', go: { to: '/orders', search: { w: account } } }] : [])] : []
  }
  const client = found?.clients?.hits.find((h) => h.key === key)
  if (client) return PROSPECT.test(key) ? [{ label: 'Open prospect', go: open }] : [{ label: 'Open client', go: open }, { label: 'Their orders', go: { to: '/orders', search: { cl: client.label } } }]
  if (key.startsWith('/counties?')) return [{ label: 'Open county', go: open }]
  if (key.startsWith('/billing/')) return [{ label: 'Open invoice', go: open }]
  return [{ label: 'Open', go: open }]
}

export const sitesOf = (county: County | undefined, linkTypes: readonly LinkType[]): { key: string; name: string; address: string }[] =>
  linkTypes.flatMap((t) => (county?.links[t.k]?.u ? [{ key: t.k, name: t.n, address: county.links[t.k]?.u ?? '' }] : []))

export const holderOf = (o: Order): string => {
  const stage = curStageOf(o)
  return o.srv?.holder?.name ?? (stage && o.a[stage] ? whoName(o.a[stage]) : '')
}

export const assigneeOf = (o: Order, id: string): string => o.srv?.stages.find((s) => s.assignee === id)?.assigneeName ?? whoName(id)

const COUNTY_KEY = '/counties?c='

export const countyKeyOf = (key: string): string | null => (key.startsWith(COUNTY_KEY) ? key.slice(COUNTY_KEY.length) : null)

export const withheldOf = (key: string, acts: readonly Act[]): boolean => key.startsWith('/people/') && !acts.length

export const itemOf = (key: string, found: Found | null, local: readonly PaletteItem[]): { label: string; hint: string; sub?: string | undefined } | undefined =>
  [found?.people, found?.clients, found?.counties, found?.invoices].flatMap((g) => g?.hits ?? []).find((h) => h.key === key) ?? local.find((i) => i.key === key)
