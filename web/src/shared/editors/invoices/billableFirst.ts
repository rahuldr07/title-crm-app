import { draftFor, unbilledOrders } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'

export const issueWhy = (client: Client, all: Invoice[]): string | null =>
  unbilledOrders(client, all) > 0 ? null : `${client.n} has no unbilled orders.`

const firstOf = (client: Client, all: Invoice[]) => all.filter((i) => i.cl === client.n).sort((a, b) => a.mi - b.mi)[0]

export function dateWhy(client: Client, all: Invoice[]): string | null {
  const { why } = draftFor(client, all)
  const first = firstOf(client, all)
  return why && first ? `${why} To bill earlier work, date it before ${first.m}.` : why
}

export function dateFix(client: Client, all: Invoice[]): string | null {
  const first = firstOf(client, all)
  return draftFor(client, all).why && first ? `Choose a day before ${first.m}: every month since has an invoice.` : null
}

export const billableFirst = (clients: Client[], all: Invoice[], wanted: string): Client | undefined =>
  clients.find((c) => c.n === wanted) ??
  clients.find((c) => !issueWhy(c, all) && !dateWhy(c, all)) ??
  clients.find((c) => !issueWhy(c, all)) ??
  clients[0]
