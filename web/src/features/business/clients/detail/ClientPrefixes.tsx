import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import type { Client } from '@/data/types'
import { PrefixForm } from './PrefixForm'
import { addPrefix, removePrefix } from './prefixes'

export function ClientPrefixes({ client: c, prefixes }: { client: Client; prefixes: string[] }) {
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const add = () =>
    openModal({
      title: `Add a prefix for ${c.n}`,
      body: (
        <PrefixForm
          client={c}
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast({ title: m, rec: c.n })
          }}
        />
      ),
    })
  const remove = (p: string) => {
    if (!refuse(removePrefix(me, c.n, p))) return
    toast({
      title: `${p} removed`,
      rec: c.n,
      text: 'Mail with that prefix now needs matching by hand.',
      action: { label: 'Undo', undo: true, on: () => void refuse(addPrefix(me, c.n, p)) },
    })
  }

  return (
    <Card>
      <CardHead
        title="Order number prefixes"
        actions={
          <Btn size="sm" variant="outline" onClick={add}>
            Add
          </Btn>
        }
      />
      <CardBody>
      <Fault text={fault} />
      {prefixes.length ? (
        <>
          <Note margin={0}>An emailed order whose number starts with one of these is filed under {c.n}. A prefix cannot belong to two clients.</Note>
          <List bare>
            {prefixes.map((p) => (
              <ListItem
                key={p}
                icon="↳"
                title={<span className="font-mono">{p}…</span>}
                right={
                  <Btn variant="outline" size="sm" aria-label={`Remove ${p}`} onClick={() => remove(p)}>
                    Remove
                  </Btn>
                }
              />
            ))}
          </List>
        </>
      ) : (
        <Empty icon="↳" action={<Btn size="sm" onClick={add}>Add one</Btn>}>
          No prefixes, so mail for {c.n} has to be matched by hand.
        </Empty>
      )}
      </CardBody>
    </Card>
  )
}
