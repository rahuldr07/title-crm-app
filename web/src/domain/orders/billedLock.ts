import { invoicesNow } from '@/domain/invoices/invoices'

export function billedRefusal(id: string): string | null {
  const invoice = invoicesNow().find((i) => i.ids?.includes(id))
  return invoice ? `${id} is billed on ${invoice.id}, so its product and fee stay as they were invoiced.` : null
}
