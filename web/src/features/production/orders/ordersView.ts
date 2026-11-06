export type OrdersView = {
  pill?: string
  pr?: string
  cl?: string
  dept?: string
  staff?: string
  due?: string
  stage?: string
  q?: string
  co?: string
  dw?: string
  own?: string
  peek?: string
  view?: string
  p?: string
}

const KEYS = ['pill', 'pr', 'cl', 'dept', 'staff', 'due', 'stage', 'q', 'co', 'dw', 'own', 'peek', 'view'] as const

const pageOf = (p: unknown): string | null => (/^[1-9]\d*$/.test(String(p ?? '')) ? String(p) : null)

export const ordersSearch = (s: Record<string, unknown>): OrdersView => {
  const p = pageOf(s.p)
  return { ...Object.fromEntries(KEYS.filter((k) => typeof s[k] === 'string' && (s[k] !== 'all' || k === 'pill')).map((k) => [k, s[k]])), ...(p ? { p } : {}) }
}

let last: OrdersView = {}

export const rememberOrdersView = ({ peek: _open, ...view }: OrdersView): void => {
  last = view
}

export const lastOrdersView = (): OrdersView => last
