import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Combobox } from '@/shared/ui/Combobox'
import { Input } from '@/shared/ui/Controls'
import { shiftOf } from '@/domain/attendance/workingDay'
import { fmtDate, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { Person } from '@/data/types'
import { useWatch } from 'react-hook-form'
import { AskResult } from '@/shared/editors/requests/LeaveSummary'
import { swapText } from '@/features/hrms/my-time/askText'
import { swapSchema } from './swapSchema'

export function SwapForm({
  peers,
  decider,
  cancelLabel = 'Cancel',
  onCancel,
  onSubmit,
}: {
  peers: Person[]
  decider: string | null
  cancelLabel?: string
  onCancel: () => void
  onSubmit: (to: string, date: string, why: string) => string | null
}) {
  const soon = new Date(now().getFullYear(), now().getMonth(), now().getDate() + 4)
  const form = useZodForm(swapSchema, { date: fmtDate(soon), to: peers[0]?.id ?? '', why: '' })
  const alert = useFormAlert()
  const [to, date] = useWatch({ control: form.control, name: ['to', 'date'] })

  return (
    <Form
      form={form}
      onSubmit={({ to, date, why }) => {
        const refused = onSubmit(to, date, why)
        if (refused) alert.fail(refused)
      }}
    >
      <Fields>
        <Field label="Which day" name="date">
          <DatePicker field zone={TZ2} />
        </Field>
        <Field label="Who" name="to">
          <Combobox field options={peers.map((p) => [p.id, `${p.n} — ${shiftOf(p).n}`] as const)} />
        </Field>
      </Fields>

      <Field label="Why" name="why">
        <Input field placeholder="Enough for whoever approves it" />
      </Field>

      <Banner tone="info" top={10}>
        Agree it with them first. This sends it to {decider ?? 'your manager'} for approval, because it changes who
        is covering that day — not because anyone doubts you.
      </Banner>

      <FormAlert alert={alert} margin="10px 0 0" />

      <AskResult>{swapText(peers.find((p) => p.id === to)?.n, date)}</AskResult>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit>{decider ? `Send to ${decider}` : 'Send'}</Btn>
      </FormActions>
    </Form>
  )
}
