import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select, Textarea } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { fmtDate, isDate, parseDate, toIst, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { useState } from 'react'
import { useWatch } from 'react-hook-form'
import { AskResult } from '@/shared/editors/requests/LeaveSummary'
import { correctionText } from '@/features/hrms/my-time/askText'
import { PLACES, type Place } from '@/domain/attendance/place'
import { correctionAsk, correctionSchema } from './correctionSchema'

export function CorrectionForm({
  day,
  decider,
  recorded,
  cancelLabel = 'Cancel',
  onSubmit,
  onCancel,
}: {
  day: Date
  decider: string | null
  recorded: (day: Date) => string | null
  cancelLabel?: string
  onSubmit: (day: string, ask: string, place: Place | null) => string | null
  onCancel: () => void
}) {
  const form = useZodForm(correctionSchema, { day: fmtDate(day), inAt: '', outAt: '', ask: '', place: '' })
  const alert = useFormAlert()
  const [refusedDay, setRefusedDay] = useState<string | null>(null)
  const [typed, inAt, outAt, ask] = useWatch({ control: form.control, name: ['day', 'inAt', 'outAt', 'ask'] })
  const picked = typed.trim() ? parseDate(typed) : null
  const record = isDate(picked) ? recorded(picked) : null
  return (
    <Form
      form={form}
      onSubmit={(v) => {
        const refused = onSubmit(v.day, correctionAsk(v), v.place === 'office' || v.place === 'home' ? v.place : null)
        if (!refused) return
        setRefusedDay(v.day)
        alert.fail(refused)
      }}
    >
      {refusedDay === typed ? <FormAlert alert={alert} title="Not sent" bottom={14} /> : null}
      <Fields>
        <Field label="Which day" name="day" wide hint={record ? `Recorded: ${record}` : 'Nothing recorded that day.'}>
          <DatePicker field id="cr-day" zone={TZ2} max={toIst(now())} />
        </Field>
        <Field label={`Correct in (${TZ2})`} name="inAt">
          <Input field id="cr-in" placeholder="15:30" inputMode="numeric" />
        </Field>
        <Field label={`Correct out (${TZ2})`} name="outAt">
          <Input field id="cr-out" placeholder="00:30" inputMode="numeric" />
        </Field>
        <Field label="Where you worked" name="place" wide>
          <Select field id="cr-place" options={[['', 'As recorded'] as const, ...PLACES]} />
        </Field>
        <Field label="What really happened (optional)" name="ask" wide hint="For example: at the sub-registrar office, or forgot to check out.">
          <Textarea field id="cr-ask" rows={2} />
        </Field>
      </Fields>
      <Note top={10}>
        What the time clock recorded goes with it, so {decider ?? 'your approver'} sees both. One open request per day.
      </Note>
      <AskResult>{correctionText(typed, correctionAsk({ inAt, outAt, ask }))}</AskResult>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit>{decider ? `Send to ${decider}` : 'Send'}</Btn>
      </FormActions>
    </Form>
  )
}
