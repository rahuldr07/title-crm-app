import { draftFor, unbilledOrders } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'

export const dateWhy = (client: Client, all: Invoice[]): string | null => draftFor(client, all).why

export const issueWhy = (client: Client, all: Invoice[]): string | null =>
  unbilledOrders(client, all) > 0 ? dateWhy(client, all) : `${client.n} has no delivered orders waiting for an invoice.`

export const billableFirst = (clients: Client[], all: Invoice[], wanted: string): Client | undefined =>
  clients.find((c) => c.n === wanted) ?? clients.find((c) => !issueWhy(c, all)) ?? clients[0]
