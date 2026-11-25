import { SEP } from '@/domain/orders/facetSep'

export type OrdersView = {
  scope?: string
  pill?: string
  stage?: string
  dw?: string
  w?: string
  cl?: string
  pr?: string
  tier?: string
  co?: string
  us?: string
  sig?: string
  q?: string
  sort?: string
  dir?: string
  peek?: string
  view?: string
  p?: string
}

export type Key = Exclude<keyof OrdersView, 'p'>

const KEYS: readonly Key[] = ['scope', 'pill', 'stage', 'dw', 'w', 'cl', 'pr', 'tier', 'co', 'us', 'sig', 'q', 'sort', 'dir', 'peek', 'view']

const pageOf = (p: unknown): string | null => (/^[1-9]\d*$/.test(String(p ?? '')) ? String(p) : null)

const OLD_PILL: Readonly<Record<string, string>> = { soon: 'due-soon', done: 'delivered', paused: 'waiting', canceled: 'all' }

const str = (x: unknown): string | undefined => (typeof x === 'string' && x !== 'all' && x !== '' ? x : undefined)

const piped = (x: unknown): string | undefined => {
  const v = str(x)
  return v && !v.includes(SEP) ? v.split(',').join(SEP) : v
}

function fromOld(s: Record<string, unknown>): Record<string, unknown> {
  const pill = str(s.pill)
  const dw = str(s.dw)
  const w = str(s.w) ?? str(s.own) ?? str(s.staff)
  return {
    ...s,
    ...(pill && OLD_PILL[pill] ? { pill: OLD_PILL[pill] } : {}),
    ...(dw === 'soon' ? { dw: undefined, ...(pill ? {} : { pill: 'due-soon' }) } : {}),
    ...(w ? { w } : {}),
    ...Object.fromEntries(['stage', 'cl', 'pr'].flatMap((k) => (str(s[k]) ? [[k, piped(s[k])]] : []))),
    ...(dw && dw !== 'soon' ? { dw: piped(dw) } : {}),
  }
}

const texted = (raw: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v]))

export const ordersSearch = (input: Record<string, unknown>): OrdersView => {
  const raw = texted(input)
  const p = pageOf(raw.p)
  const given = fromOld(raw)
  return { ...Object.fromEntries(KEYS.filter((k) => typeof given[k] === 'string' && (given[k] !== 'all' || k === 'pill' || k === 'scope')).map((k) => [k, given[k]])), ...(p ? { p } : {}) }
}
