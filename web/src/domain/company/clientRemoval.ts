import { companyStore } from './companyStore'
import { CLIENT_CAPABILITY } from './clients'
import { refusal, type Actor } from '@/domain/auth/permissions'
import { invoicesNow } from '@/domain/invoices/invoices'
import { clientFigures } from '@/domain/invoices/billing'

export function removeClient(actor: Actor, name: string): string | null {
  const refused = refusal(actor, CLIENT_CAPABILITY, 'Changing a client')
  if (refused) return refused
  const invoices = invoicesNow().filter((i) => i.cl === name).length
  const orders = clientFigures({ n: name }, invoicesNow()).orders
  if (invoices || orders)
    return `${name} has ${invoices} invoice${invoices === 1 ? '' : 's'} and ${orders} order${orders === 1 ? '' : 's'} on file, so it cannot be removed. Mark it inactive instead.`
  companyStore.update((prev) => ({ ...prev, clients: prev.clients.filter((c) => c.n !== name) }))
  return null
}
