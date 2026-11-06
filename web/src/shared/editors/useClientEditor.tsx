import { Refusal } from '@/shared/lib/refusal'
import { useUi } from '@/shared/ui/UiProvider'
import type { Client } from '@/data/types'
import { useConfirm } from '@/shared/ui/Confirm'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClients } from '@/domain/company/clients'
import { removeClient } from '@/domain/company/clientRemoval'
import { money } from '@/shared/lib/format'
import { invoicesNow } from '@/domain/invoices/invoices'
import { clientFigures } from '@/domain/invoices/billing'
import { ClientForm, type ClientSave } from './ClientForm'

export function useClientEditor() {
  const { openModal, closeModal, closeAll, toast } = useUi()
  const ask = useConfirm()
  const { me, can } = useSession()
  const clients = useClients()

  const editClient = (name?: string, draft?: Partial<Client>, save?: ClientSave) =>
    openModal({
      title: name ? `Edit ${name}` : 'Add a client',
      body: (
        <ClientForm
          name={name}
          draft={draft}
          save={save}
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
        />
      ),
    })

  const confirmRemove = (name: string) => {
    const c = clients.find((x) => x.n === name)
    if (!c) return
    const f = clientFigures(c, invoicesNow(clients))
    const kept = f.invoices || f.orders
    ask({
      intent: 'loss',
      title: `Remove ${name}?`,
      body: 'Marking them inactive stops new orders without losing anything. Removing is only right when the record should never have existed.',
      facts: [
        ['Orders', f.orders.toLocaleString()],
        ...(can('pricing') ? ([['Invoiced', `${money(f.invoiced)} on ${f.invoices} invoice${f.invoices === 1 ? '' : 's'}`]] as [string, string][]) : []),
      ],
      confirm: `Remove ${name}`,
      cancel: 'Keep the client',
      typeToConfirm: name,
      ...(kept ? { blocked: `${name} has ${f.orders.toLocaleString()} orders and ${f.invoices} invoices on file, which would lose their client. Edit the client and mark it inactive instead.` } : {}),
      onConfirm: () => {
        const refused = removeClient(me, name)
        if (refused) throw new Refusal(refused)
        closeAll()
        toast({ title: 'Client removed', rec: name })
      },
    })
  }

  return { editClient, confirmRemove }
}
