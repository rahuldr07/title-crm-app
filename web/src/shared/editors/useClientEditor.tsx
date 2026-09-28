import { useUi } from '@/shared/ui/UiProvider'
import type { Client } from '@/data/types'
import { ClientForm, ClientDelete, type ClientSave } from './ClientForm'

export function useClientEditor() {
  const { openModal, closeModal, toast } = useUi()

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

  const confirmRemove = (name: string) =>
    openModal({
      title: `Remove ${name}?`,
      body: (
        <ClientDelete
          name={name}
          onCancel={() => editClient(name)}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
        />
      ),
    })

  return { editClient, confirmRemove }
}
