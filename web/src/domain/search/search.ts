export const WHY_LABEL: Record<string, string> = {
  buyer: 'Buyer',
  seller: 'Seller',
  parcel: 'Parcel',
  lender: 'Lender',
  county: 'County',
  client_file_number: 'Client’s file number',
  product: 'Product',
  instructions: 'Client’s instructions',
  number: 'Order number',
  address: 'Address',
  client: 'Client',
}

export interface FoundItem {
  key: string
  label: string
  hint: string
  sub?: string
}

export interface OrderFound {
  key: string
  number: string
  uuid?: string
  title: string
  sub: string
  why: { label: string; value: string; whole: boolean }[]
  pills: { text: string; tone?: 'bad' | 'warn' | 'ok' }[]
  strength: number
  countyId?: string
  address: string
}

interface Hits<T> {
  total: number
  hits: T[]
}

export interface Found {
  orders: Hits<OrderFound> | null
  people: Hits<FoundItem> | null
  clients: Hits<FoundItem> | null
  counties: Hits<FoundItem> | null
  invoices: Hits<FoundItem> | null
  holder: { id: string; name: string } | null
  corrected: { typed: string; read: string }[]
}

export const totalOf = (f: Found): number => [f.orders, f.people, f.clients, f.counties, f.invoices].reduce((n, g) => n + (g?.total ?? 0), 0)
