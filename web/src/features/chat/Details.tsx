import { useState } from 'react'
import { useWatch } from 'react-hook-form'
import type { ChatKind } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { GROUP_MAX, isMuted, mayManage, presenceSentence, type Conversation, type Presence, type Zone } from '@/domain/chat/chat'
import { useChatSource } from '@/domain/chat/source'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { now } from '@/shared/lib/clock'
import { Refusal } from '@/shared/lib/refusal'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { useConfirm } from '@/shared/ui/Confirm'
import { Switch } from '@/shared/ui/Controls'
import { Field, Form, FormAlert } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { RowActions } from '@/shared/ui/RowActions'
import { useUi } from '@/shared/ui/UiProvider'
import { addSchema, FOREVER, muteLine, personOpts, renameSchema, tomorrow } from './chatForms'
import { zoneFor } from './chatText'

const KIND: Record<ChatKind, string> = { direct: 'Direct message', room: 'Department room', group: 'Group', announce: 'Announcements', order: 'Order thread' }

const DOT: Record<Presence['kind'], 'in' | 'break' | 'off'> = { in: 'in', working: 'in', break: 'break', leave: 'off', off: 'off' }

function Rename({ conv }: { conv: Conversation }) {
  const source = useChatSource()
  const { toast } = useUi()
  const form = useZodForm(renameSchema, { title: conv.title })
  const alert = useFormAlert()
  return (
    <Form form={form} onSubmit={({ title }) => void source.rename(conv.id, title).then((r) => (r ? alert.fail(r) : toast({ title: 'Group renamed', rec: title })))}>
      <FormAlert alert={alert} bottom={14} />
      <div className="flex items-end gap-2">
        <Field label="Name" name="title" className="min-w-0 flex-1">
          <Input field autoComplete="off" />
        </Field>
        <Btn submit variant="outline">
          Rename
        </Btn>
      </div>
    </Form>
  )
}

function AddPeople({ conv, zone }: { conv: Conversation; zone: Zone }) {
  const source = useChatSource()
  const { toast } = useUi()
  const form = useZodForm(addSchema(GROUP_MAX - conv.members.length), { members: [] })
  const alert = useFormAlert()
  const members = useWatch({ control: form.control, name: 'members' })
  return (
    <Form
      form={form}
      onSubmit={({ members }) =>
        void source.addMembers(conv.id, members).then((r) => {
          if (r) return alert.fail(r)
          form.reset({ members: [] })
          toast({ title: members.length === 1 ? `${source.name(members[0] ?? '')} added` : `${members.length} people added`, rec: conv.title })
        })
      }
    >
      <FormAlert alert={alert} bottom={14} />
      <div className="flex items-end gap-2">
        <Field label="Add people" name="members" className="min-w-0 flex-1">
          <Combobox
          field
          multi
          search
          placeholder="Choose people"
          options={personOpts(source, zone, conv.members.map((m) => m.id))}
          value={members}
          onChange={(v) => form.setValue('members', v, { shouldDirty: true, shouldValidate: true })}
          />
        </Field>
        <Btn submit variant="outline">
          Add
        </Btn>
      </div>
    </Form>
  )
}

export function Details({ id, onGone }: { id: string; onGone: () => void }) {
  const source = useChatSource()
  const { me, can } = useSession()
  const { toast } = useUi()
  const ask = useConfirm()
  const [said, setSaid] = useState<string | null>(null)
  const conv = source.conversations().find((c) => c.id === id)
  if (!conv) return <p>This conversation is not one of yours any more.</p>
  const zone = zoneFor(can('all'), me.dep.length)
  const manage = mayManage(conv, source.me)
  const at = now()
  const run = (write: Promise<string | null>, done: () => void) =>
    void write.then((r) => {
      setSaid(r)
      if (!r) done()
    })
  const mute = (until: Date | null, title: string) => run(source.mute(conv.id, until), () => toast({ title, rec: conv.title }))
  const people = [...conv.members].sort((a, b) => Number(b.id === source.me) - Number(a.id === source.me) || source.name(a.id).localeCompare(source.name(b.id)))
  return (
    <div className="grid gap-5">
      <p className="text-13 text-ink2">{`${KIND[conv.kind]} · ${conv.members.length} ${conv.members.length === 1 ? 'person' : 'people'}`}</p>
      {said ? (
        <p role="alert" className="text-13 text-danger-text">
          {said}
        </p>
      ) : null}
      {conv.kind === 'group' && manage ? <Rename conv={conv} /> : null}
      <section aria-labelledby={`${id}-people`} className="grid gap-2">
        <h3 id={`${id}-people`} className="text-15 font-semibold">
          People
        </h3>
        <ul className="grid gap-2">
          {people.map((m) => {
            const name = source.name(m.id)
            const p = source.presence(m.id)
            return (
              <li key={m.id} className="flex items-center gap-3">
                <Avatar small name={name} state={p ? DOT[p.kind] : undefined} />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-15">
                    {m.id === source.me ? `${name} (you)` : name}
                    {m.owner ? <span className="ml-1.5 text-13 text-ink2">Owner</span> : null}
                  </span>
                  {p ? <span className="text-13 text-ink2">{presenceSentence(p, zone)}</span> : null}
                </span>
                {manage && m.id !== source.me ? (
                  <Btn
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${name}`}
                    onClick={() =>
                      ask({
                        intent: 'check',
                        title: `Remove ${name}?`,
                        body: `${name} leaves ${conv.title} and can no longer read it, including earlier messages.`,
                        confirm: 'Remove',
                        cancel: 'Keep them',
                        onConfirm: async () => {
                          const r = await source.removeMember(conv.id, m.id)
                          if (r) throw new Refusal(r)
                          toast({ title: `${name} removed`, rec: conv.title })
                        },
                      })
                    }
                  >
                    Remove
                  </Btn>
                ) : null}
              </li>
            )
          })}
        </ul>
        {manage ? <AddPeople conv={conv} zone={zone} /> : null}
      </section>
      <section aria-labelledby={`${id}-alerts`} className="grid gap-2">
        <h3 id={`${id}-alerts`} className="text-15 font-semibold">
          Notifications
        </h3>
        <p className="text-13 text-ink2">{muteLine(conv, at, zone)}</p>
        <div>
          {isMuted(conv, at) ? (
            <Btn variant="outline" size="sm" onClick={() => mute(null, 'Unmuted')}>
              Unmute
            </Btn>
          ) : (
            <RowActions
              name="Mute"
              trigger={
                <Btn variant="outline" size="sm">
                  Mute
                </Btn>
              }
              actions={[
                { label: 'For an hour', onSelect: () => mute(new Date(at.getTime() + 3_600_000), 'Muted for an hour') },
                { label: 'Until tomorrow', onSelect: () => mute(tomorrow(at, zone), 'Muted until tomorrow') },
                { label: 'Until I turn it back on', onSelect: () => mute(FOREVER, 'Muted') },
              ]}
            />
          )}
        </div>
        <Field layout="wrap" className="flex items-center gap-3 text-15" label="Pin to the top of the list">
          <Switch field checked={conv.pinned} onChange={(on) => run(source.pin(conv.id, on), () => toast({ title: on ? 'Pinned' : 'Unpinned', rec: conv.title }))} />
        </Field>
      </section>
      <div className="flex flex-wrap gap-2">
        <Btn
          variant="outline"
          onClick={() =>
            run(source.hide(conv.id, true), () => {
              onGone()
              toast({ title: 'Hidden from the list', rec: conv.title, text: 'Search the list to find it again.', action: { label: 'Undo', undo: true, on: () => void source.hide(conv.id, false) } })
            })
          }
        >
          Hide
        </Btn>
        {conv.kind === 'group' ? (
          <Btn
            variant="outline"
            onClick={() =>
              ask({
                intent: 'loss',
                title: `Leave ${conv.title}?`,
                body: 'You will no longer read it, including earlier messages. Someone in it can add you back.',
                confirm: 'Leave',
                cancel: 'Stay',
                onConfirm: async () => {
                  const r = await source.leave(conv.id)
                  if (r) throw new Refusal(r)
                  onGone()
                  toast({ title: 'You left the group', rec: conv.title })
                },
              })
            }
          >
            Leave group
          </Btn>
        ) : null}
      </div>
    </div>
  )
}
