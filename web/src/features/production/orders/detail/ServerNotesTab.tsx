import { useState } from 'react'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { Fault } from '@/shared/ui/Fault'
import { Zone } from '@/shared/ui/Zone'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtDT } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { accountName } from '@/domain/people/accountName'
import { etWall } from '@/domain/orders/orders.map'
import { useOrderPage, useOrderPageWrites } from '@/domain/orders/useOrderPage'
import { useOrderWritesPending } from '@/domain/orders/useOrdersServer'

export function ServerNotesTab({ uuid, order, locked = null }: { uuid: string; order: string; locked?: string | null }) {
  const { account } = useSession()
  const staff = useStaff()
  const page = useOrderPage(uuid)
  const writes = useOrderPageWrites(uuid)
  const pending = useOrderWritesPending()
  const { toast } = useUi()
  const ask = useConfirm()
  const [text, setText] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const me = { accountId: account?.account_id, name: account?.name }
  const unread = page.failed ? 'The notes could not be read from the server. Reload to try again.' : locked

  const post = async () => {
    const refused = await writes.addNote(text.trim())
    setFault(refused)
    if (refused) return
    setText('')
    toast({ title: 'Note added', rec: order })
  }

  return (
    <Card>
      <CardHead title="Internal notes" />
      <div className="p-4">
        <Fault text={fault ?? unread} />
        <Textarea
          label="Add a note"
          rows={3}
          placeholder="Add a note — visible to your team only"
          value={text}
          disabled={!!unread}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="mt-2.5">
          <Btn size="sm" busy={pending} {...blockedBy(unread, !text.trim() && 'Type the note first.')} onClick={() => void post()}>
            Add note
          </Btn>
        </div>
      </div>
      {page.loading ? <Note margin="0 16px 16px">Loading the notes.</Note> : null}
      <List bare>
        {!page.loading && !page.notes.length ? <ListItem title="No notes on this order yet." /> : null}
        {page.notes.map((n) => {
          const by = accountName(n.author_id, staff, me)
          return (
            <ListItem
              key={n.id}
              icon={<Avatar name={by} />}
              title={by}
              detail={n.body}
              right={
                <span className="flex items-center gap-3">
                  <span className="font-mono tabular-nums text-13">
                    {fmtDT(etWall(n.created_at))} <Zone z="ET" />
                  </span>
                  {n.author_id === account?.account_id ? (
                    <Btn
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        ask({
                          intent: 'loss',
                          title: 'Remove this note?',
                          body: 'The note is taken off the order. The order history keeps that a note was removed.',
                          confirm: 'Remove note',
                          cancel: 'Keep it',
                          onConfirm: async () => {
                            const refused = await writes.removeNote(n.id)
                            if (refused) throw new Refusal(refused)
                            toast({ title: 'Note removed', rec: order })
                          },
                        })
                      }
                    >
                      Remove
                    </Btn>
                  ) : null}
                </span>
              }
            />
          )
        })}
      </List>
    </Card>
  )
}
