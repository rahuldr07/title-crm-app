import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { useTimeRules } from '@/domain/attendance/timeRules'
import { hm } from '@/domain/attendance/workingDay'
import { fmtDate, toIst, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { useWatch } from 'react-hook-form'
import { AskResult } from '@/shared/editors/requests/LeaveSummary'
import { overtimeText } from '@/features/hrms/my-time/askText'
import { MAX_OVERTIME_MINUTES } from '@/domain/payroll/overtime'
import { MIN_MINUTES, overtimeSchema } from './overtimeSchema'

export function OvertimeForm({
  workedMins,
  decider,
  cancelLabel = 'Cancel',
  onCancel,
  onSubmit,
}: {
  workedMins: number
  decider: string | null
  cancelLabel?: string
  onCancel: () => void
  onSubmit: (date: string, minutes: number, why: string) => string | null
}) {
  const { otAfterMins } = useTimeRules()
  const over = Math.max(0, workedMins - otAfterMins)
  const form = useZodForm(overtimeSchema, { date: fmtDate(toIst(now())), minutes: String(over || 60), why: '' })
  const alert = useFormAlert()
  const [date, minutes] = useWatch({ control: form.control, name: ['date', 'minutes'] })

  return (
    <Form
      form={form}
      onSubmit={({ date, minutes, why }) => {
        const refused = onSubmit(date, minutes, why)
        if (refused) alert.fail(refused)
      }}
    >
      <Fields>
        <Field label="Date" name="date">
          <DatePicker field zone={TZ2} />
        </Field>
        <Field label="Minutes" name="minutes">
          <Input field mono type="number" min={MIN_MINUTES} max={MAX_OVERTIME_MINUTES} step={15} />
        </Field>
      </Fields>

      <Field
        label="Why it was needed"
        hint="Overtime with no reason is impossible to argue for at budget time, and impossible to refuse fairly."
        name="why"
      >
        <Textarea field rows={3} placeholder="What would not have been done otherwise" />
      </Field>

      {over ? (
        <Banner tone="info" top={10}>
          Your punches today show {hm(workedMins)} worked against a{' '}
          {otAfterMins / 60}-hour day — {hm(over)} over.
        </Banner>
      ) : null}

      <FormAlert alert={alert} margin="10px 0 0" />

      <AskResult>{overtimeText(date, parseInt(minutes, 10))}</AskResult>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit>{decider ? `Send to ${decider}` : 'Send'}</Btn>
      </FormActions>
    </Form>
  )
}
