import { useSession } from '@/domain/auth/SessionProvider'
import { useChatSource } from '@/domain/chat/source'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Field, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { directSchema, personOpts } from './chatForms'
import { zoneFor } from './chatText'

export function NewMessageDialog({ onOpen, onCancel }: { onOpen: (id: string) => void; onCancel: () => void }) {
  const source = useChatSource()
  const { me, can } = useSession()
  const form = useZodForm(directSchema, { who: '' })
  const alert = useFormAlert()
  return (
    <Form form={form} onSubmit={({ who }) => void source.openDirect(who).then((s) => (s.refused === null ? onOpen(s.id) : alert.fail(s.refused)))}>
      <FormAlert alert={alert} bottom={14} />
      <Field label="To" name="who" hint="Anyone in the company. If you already talk to them, that conversation opens.">
        <Combobox field search placeholder="Find a person" options={personOpts(source, zoneFor(can('all'), me.dep.length))} />
      </Field>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Message</Btn>
      </FormActions>
    </Form>
  )
}
