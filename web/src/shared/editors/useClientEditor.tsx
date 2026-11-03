import { Refusal } from '@/shared/lib/refusal'
import { useUi } from '@/shared/ui/UiProvider'
import type { Client } from '@/data/types'
import { useConfirm } from '@/shared/ui/Confirm'
import { useSession } from '@/domain/auth/SessionProvider'
import { removeClient, useClients } from '@/domain/company/clients'
import { money } from '@/shared/lib/format'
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
          onRemove={(x) => confirmRemove(x)}
        />
      ),
    })

  const confirmRemove = (name: string) => {
    const c = clients.find((x) => x.n === name)
    if (!c) return
    ask({
      intent: 'loss',
      title: `Remove ${name}?`,
      body: 'Marking them inactive stops new orders without losing anything. Removing is only right when the record should never have existed.',
      facts: [
        ['Orders', c.orders === undefined ? 'not held by the server yet' : c.orders.toLocaleString()],
        ...(can('pricing') ? ([['Invoiced', money(c.total ?? 0)]] as [string, string][]) : []),
      ],
      confirm: `Remove ${name}`,
      cancel: 'Keep the client',
      typeToConfirm: name,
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
