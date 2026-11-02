import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert, ReadOnly } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { useLevels } from '@/domain/assignment/levels'
import { stateName } from '@/domain/assignment/qualification'
import { useSession } from '@/domain/auth/SessionProvider'
import { Note } from '@/shared/ui/Layout'
import { addCountySchema } from './addCountySchema'

export function AddCountyForm({ st, onDone }: { st: string; onDone: (msg: string) => void }) {
  const { me } = useSession()
  const { addCounty, countiesIn } = useLevels(me)
  const form = useZodForm(addCountySchema, { name: '' })
  const alert = useFormAlert()
  const have = countiesIn(st).length

  return (
    <Form
      form={form}
      onSubmit={({ name }) => {
        const r = addCounty(st, name)
        if (!r.ok) return alert.fail(r.error)
        onDone(`${name} added to ${stateName(st)}`)
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="County name" name="name">
          <Input field id="lc-n" placeholder="Allegheny" autoComplete="off" />
        </Field>
        <Field label="State" as="text">
          <ReadOnly>
            <span className="font-mono tabular-nums">
              {st} — {stateName(st)}
            </span>
          </ReadOnly>
        </Field>
      </Fields>
      <Note top={12}>
        It is added to the county list with no links on file, so it shows up under <b>Counties</b> as something to
        fill in.{' '}
        {have
          ? `${stateName(st)} currently has ${have} on file.`
          : `This would be the first county on file for ${stateName(st)}.`}
      </Note>
      <FormActions>
        <Btn submit>Add county</Btn>
      </FormActions>
    </Form>
  )
}
