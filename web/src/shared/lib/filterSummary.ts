const SINGULAR: Record<string, string> = {
  checks: 'check',
  clients: 'client',
  costs: 'cost',
  counts: 'count',
  counties: 'county',
  defects: 'defect',
  deliveries: 'delivery',
  departments: 'department',
  documents: 'document',
  entries: 'entry',
  events: 'event',
  instalments: 'instalment',
  invoices: 'invoice',
  'late deliveries': 'late delivery',
  'late marks': 'late mark',
  'late punches': 'late punch',
  leads: 'lead',
  'leave types': 'leave type',
  links: 'link',
  loans: 'loan',
  months: 'month',
  orders: 'order',
  'open orders': 'open order',
  'delivered orders': 'delivered order',
  'finished orders': 'finished order',
  'late orders': 'late order',
  overruns: 'overrun',
  payslips: 'payslip',
  people: 'person',
  products: 'product',
  punches: 'punch',
  rates: 'rate',
  ratings: 'rating',
  requests: 'request',
  rules: 'rule',
  'stage tasks': 'stage task',
  stages: 'stage',
}

export function filterSummary(shown: number, total: number, noun: string, parts: string[], onlySearch = false): string {
  const tail = parts.length ? ` ${parts.join(', ')}` : ''
  if (shown === 0) return `No ${noun}${tail}.${parts.length ? ` ${onlySearch ? 'Clear the search' : 'Take a filter off'} to see more.` : ''}`
  return `Showing ${shown} of ${total} ${total === 1 ? (SINGULAR[noun] ?? noun) : noun}${tail}.`
}

export const counted = (n: number, noun: string): string => `${n} ${n === 1 ? (SINGULAR[noun] ?? noun) : noun}`
