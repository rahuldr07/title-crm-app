import type { InvoiceStatus, PaymentMethod, WireInvoice, WireMatrix, WireUnbilled } from './invoices.api'

export const toCents = (amount: string): bigint => {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim())
  if (!m) return 0n
  const cents = BigInt(m[2] ?? '0') * 100n + BigInt((m[3] ?? '').padEnd(2, '0') || '0')
  return m[1] ? -cents : cents
}

export const fromCents = (cents: bigint): string => {
  const neg = cents < 0n
  const abs = neg ? -cents : cents
  return `${neg ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`
}

export const sumMoney = (amounts: readonly string[]): string => fromCents(amounts.reduce((a, x) => a + toCents(x), 0n))

export const isPositive = (amount: string): boolean => toCents(amount) > 0n

export const exceeds = (amount: string, owed: string): boolean => toCents(amount) > toCents(owed)

export const STATUS_LABEL: Record<InvoiceStatus, [string, 'n' | 'b' | 'v' | 'r' | 'd']> = {
  draft: ['Draft', 'n'],
  issued: ['Open', 'b'],
  partly_paid: ['Part paid', 'r'],
  paid: ['Paid', 'v'],
  credited: ['Credited', 'v'],
  overdue: ['Overdue', 'd'],
  void: ['Void', 'n'],
}

export const METHOD_LABEL: Record<PaymentMethod, string> = { ach: 'ACH', wire: 'Wire', check: 'Check', card: 'Card', other: 'Other' }

export const METHODS: readonly PaymentMethod[] = ['ach', 'wire', 'check', 'card', 'other']

export const invoiceName = (i: Pick<WireInvoice, 'number' | 'client_code' | 'period_month'>): string =>
  i.number ?? `Draft · ${i.client_code}${i.period_month ? ` · ${i.period_month}` : ''}`

export const owes = (i: Pick<WireInvoice, 'status' | 'outstanding'>): boolean =>
  (i.status === 'issued' || i.status === 'partly_paid' || i.status === 'overdue') && toCents(i.outstanding) > 0n

export interface Actions {
  issue: boolean
  void: boolean
  pay: boolean
  credit: boolean
}

export const actionsFor = (i: Pick<WireInvoice, 'status' | 'outstanding'>): Actions => ({
  issue: i.status === 'draft',
  void: i.status === 'draft',
  pay: owes(i),
  credit: owes(i),
})

export function statusCounts(list: readonly Pick<WireInvoice, 'status'>[]): [InvoiceStatus | 'all', number][] {
  const keys: InvoiceStatus[] = ['draft', 'issued', 'partly_paid', 'overdue', 'paid', 'credited', 'void']
  return [['all', list.length], ...keys.map((k) => [k, list.filter((i) => i.status === k)] as const).map(([k, l]) => [k, l.length] as [InvoiceStatus, number])]
}

export interface Totals {
  invoiced: string
  paid: string
  outstanding: string
  overdue: string
}

export function totalsOf(list: readonly WireInvoice[]): Totals {
  const live = list.filter((i) => i.status !== 'void' && i.status !== 'draft')
  return {
    invoiced: sumMoney(live.map((i) => i.total)),
    paid: sumMoney(live.map((i) => i.paid)),
    outstanding: sumMoney(live.filter(owes).map((i) => i.outstanding)),
    overdue: sumMoney(live.filter((i) => i.status === 'overdue').map((i) => i.outstanding)),
  }
}

export interface UnbilledGroup {
  clientId: string
  code: string
  name: string
  everyOrder: boolean
  months: { month: string; orders: WireUnbilled[]; total: string }[]
}

export function groupUnbilled(list: readonly WireUnbilled[]): UnbilledGroup[] {
  const by = new Map<string, UnbilledGroup>()
  for (const o of list) {
    const g = by.get(o.client_id) ?? { clientId: o.client_id, code: o.client_code, name: o.client_name, everyOrder: o.invoices_every_order, months: [] }
    let m = g.months.find((x) => x.month === o.month)
    if (!m) {
      m = { month: o.month, orders: [], total: '0.00' }
      g.months.push(m)
    }
    m.orders.push(o)
    by.set(o.client_id, g)
  }
  return [...by.values()]
    .map((g) => ({
      ...g,
      months: g.months.map((m) => ({ ...m, total: sumMoney(m.orders.map((o) => o.fee)) })).sort((a, b) => a.month.localeCompare(b.month)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function cellOf(matrix: Pick<WireMatrix, 'cells'>, clientId: string, month: string): { invoices: number; amount: string } | null {
  const c = matrix.cells.find((x) => x.client_id === clientId && x.month === month)
  return c ? { invoices: c.invoices, amount: c.amount } : null
}

export interface InvoiceFilter {
  client: string
  status: InvoiceStatus | 'all'
  month: string
}

export const NO_FILTER: InvoiceFilter = { client: 'all', status: 'all', month: 'all' }

export const filterInvoices = (list: readonly WireInvoice[], f: InvoiceFilter): WireInvoice[] =>
  list.filter((i) => (f.client === 'all' || i.client_id === f.client) && (f.status === 'all' || i.status === f.status) && (f.month === 'all' || i.month === f.month))

export const queryFor = (f: InvoiceFilter) => ({
  ...(f.client !== 'all' ? { client_id: f.client } : {}),
  ...(f.status !== 'all' ? { status: f.status } : {}),
  ...(f.month !== 'all' ? { month: f.month } : {}),
})

export function paymentProblem(amount: string, owed: string): string | null {
  if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) return 'Write the amount as dollars and cents, like 250.00.'
  if (!isPositive(amount)) return 'A payment has to be above zero.'
  if (exceeds(amount, owed)) return `That is more than the ${owed} still owed.`
  return null
}

export function creditProblem(amount: string, reason: string, owed: string): string | null {
  if (!reason.trim()) return 'A credit note needs a reason.'
  if (!amount.trim()) return null
  return paymentProblem(amount, owed)
}
