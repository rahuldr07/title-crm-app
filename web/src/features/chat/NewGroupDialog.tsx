import { useWatch } from 'react-hook-form'
import { useSession } from '@/domain/auth/SessionProvider'
import { GROUP_MAX, TITLE_MAX, type WhoAdds } from '@/domain/chat/chat'
import { useChatSource } from '@/domain/chat/source'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Radio } from '@/shared/ui/Controls'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { groupSchema, personOpts } from './chatForms'
import { zoneFor } from './chatText'

const WHO_ADDS: [WhoAdds, string, string][] = [
  ['owners', 'Owners only', 'Only owners add and remove people. You are the first owner.'],
  ['anyone', 'Anyone in the group', 'Everyone in the group can add and remove people.'],
]

export function NewGroupDialog({ onOpen, onCancel }: { onOpen: (id: string) => void; onCancel: () => void }) {
  const source = useChatSource()
  const { me, can } = useSession()
  const form = useZodForm(groupSchema, { title: '', members: [], whoAdds: 'owners' })
  const alert = useFormAlert()
  const whoAdds = useWatch({ control: form.control, name: 'whoAdds' })
  const members = useWatch({ control: form.control, name: 'members' })
  return (
    <Form
      form={form}
      onSubmit={({ title, members, whoAdds }) => void source.createGroup(title, members, whoAdds).then((s) => (s.refused === null ? onOpen(s.id) : alert.fail(s.refused)))}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        <Field label="Name" name="title" hint={`Up to ${TITLE_MAX} characters, such as “Weekend cover”.`} wide>
          <Input field autoComplete="off" />
        </Field>
        <Field label="People" name="members" hint={`You are in it. Up to ${GROUP_MAX} people in all.`} wide>
          <Combobox
            field
            multi
            search
            placeholder="Choose people"
            options={personOpts(source, zoneFor(can('all'), me.dep.length))}
            value={members}
            onChange={(v) => form.setValue('members', v, { shouldDirty: true, shouldValidate: true })}
          />
        </Field>
        <Field label="Who can add people" as="group" id="chat-who-adds" wide>
          <div className="tf-choices" role="radiogroup" aria-labelledby="chat-who-adds">
            {WHO_ADDS.map(([v, title, detail]) => (
              <Radio
                key={v}
                field
                name="chat-who-adds"
                card={{ title, detail }}
                checked={whoAdds === v}
                onChange={() => form.setValue('whoAdds', v, { shouldDirty: true })}
              />
            ))}
          </div>
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Make group</Btn>
      </FormActions>
    </Form>
  )
}
