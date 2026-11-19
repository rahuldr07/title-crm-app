import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Note } from '@/shared/ui/Layout'
import { fmtDate, toIst, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { useState } from 'react'
import { useWatch } from 'react-hook-form'
import { AskResult } from '@/shared/editors/requests/LeaveSummary'
import { correctionText } from '@/features/hrms/my-time/askText'
import { PLACES, type Place } from '@/domain/attendance/place'
import { correctionSchema } from './correctionSchema'

export function CorrectionForm({
  day,
  decider,
  cancelLabel = 'Cancel',
  onSubmit,
  onCancel,
}: {
  day: Date
  decider: string | null
  cancelLabel?: string
  onSubmit: (day: string, ask: string, place: Place | null) => string | null
  onCancel: () => void
}) {
  const form = useZodForm(correctionSchema, { day: fmtDate(day), ask: '', place: '' })
  const alert = useFormAlert()
  const [refusedDay, setRefusedDay] = useState<string | null>(null)
  const [typed, ask] = useWatch({ control: form.control, name: ['day', 'ask'] })
  return (
    <Form
      form={form}
      onSubmit={({ day: d, ask, place }) => {
        const refused = onSubmit(d, ask, place === 'office' || place === 'home' ? place : null)
        if (!refused) return
        setRefusedDay(d)
        alert.fail(refused)
      }}
    >
      {refusedDay === typed ? <FormAlert alert={alert} title="Not sent" bottom={14} /> : null}
      <Fields>
        <Field label="Which day" name="day">
          <DatePicker field id="cr-day" zone={TZ2} max={toIst(now())} />
        </Field>
      </Fields>
      <Field label="Where you worked" name="place" style={{ marginTop: 15 }}>
        <Select field id="cr-place" options={[['', 'As recorded'] as const, ...PLACES]} />
      </Field>
      <Field label="What really happened" name="ask" style={{ marginTop: 15 }} hint="For example: at the sub-registrar office from 15:30, or forgot to punch out at 00:30.">
        <Textarea field id="cr-ask" rows={2} />
      </Field>
      <Note top={10}>
        What the time clock recorded goes with it, so {decider ?? 'your approver'} sees both. One open request per day.
      </Note>
      <AskResult>{correctionText(typed, ask)}</AskResult>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit>{decider ? `Send to ${decider}` : 'Send'}</Btn>
      </FormActions>
    </Form>
  )
}
