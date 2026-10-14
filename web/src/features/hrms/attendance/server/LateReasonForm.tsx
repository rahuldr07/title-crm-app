import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'

export function LateReasonForm({ day, onDone, onCancel }: { day: string; onDone: (m: string) => void; onCancel: () => void }) {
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
        void writes.lateReason(day, why.trim()).then((o) => (o.error ? setFault(o.error) : onDone('Reason recorded')))
      }}
    >
      {fault ? (
        <div role="alert">
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Fields>
        <Field label="What held you up" wide>
          <Textarea label="What held you up" value={why} onChange={(e) => setWhy(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="ghost" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit disabled={busy}>
          Save
        </Btn>
      </FormActions>
    </form>
  )
}
