import { useState } from 'react'
import { Fault } from '@/shared/ui/Fault'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { dayLabel } from '@/shared/lib/ist'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'

export function LateReasonForm({ day, onDone, onCancel }: { day: string; onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const [why, setWhy] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!why.trim()) return setFault('Write what held you up.')
        void writes.lateReason(day, why.trim()).then((o) => (o.error ? setFault(o.error) : onDone({ title: 'Reason recorded', rec: dayLabel(day) })))
      }}
    >
      <Fault text={fault} />
      <Fields>
        <Field label="What held you up" wide>
          <Textarea label="What held you up" value={why} onChange={(e) => setWhy(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit busy={busy}>
          Save
        </Btn>
      </FormActions>
    </form>
  )
}
