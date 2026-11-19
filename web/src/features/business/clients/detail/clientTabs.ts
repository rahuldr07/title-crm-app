export const CLIENT_TABS = ['Overview', 'Orders', 'Invoices', 'Statement', 'Rates and turnaround', 'Contacts and notes'] as const

export type ClientTab = (typeof CLIENT_TABS)[number]

const OLD: Readonly<Record<string, ClientTab>> = {
  Turnaround: 'Rates and turnaround',
  Prices: 'Rates and turnaround',
  'Order prefixes': 'Rates and turnaround',
  Rates: 'Rates and turnaround',
}

export function clientTab(asked: string | undefined, shown: readonly ClientTab[]): ClientTab {
  const tab = asked === undefined ? undefined : (OLD[asked] ?? asked)
  return shown.find((t) => t === tab) ?? 'Overview'
}
