import { balance, dueOn } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'

export function owedFirst(list: readonly Invoice[], clients: readonly Pick<Client, 'n' | 'terms'>[]): Invoice[] {
  const terms = new Map(clients.map((c) => [c.n, c.terms]))
  const due = (i: Invoice) => +dueOn(i, terms.get(i.cl) ?? '')
  return [...list].sort((a, b) => {
    const owing = balance(a) > 0
    return Number(balance(b) > 0) - Number(owing) || (owing ? due(a) - due(b) : +b.issued - +a.issued) || a.id.localeCompare(b.id)
  })
}
