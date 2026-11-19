import { useState } from 'react'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useQueryClient } from '@tanstack/react-query'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'
import { useUi } from '@/shared/ui/UiProvider'
import { stepUpWithCode, stepUpWithPassword, stepUpWithRecovery } from '@/domain/people/staff.api'
import { STEP_UP_LABEL, guarded, stepUpFault, stepUpProblem, type StepUpMethod } from '@/domain/people/stepUp'

const CALL: Record<StepUpMethod, (value: string) => Promise<unknown>> = {
  password: stepUpWithPassword,
  code: stepUpWithCode,
  recovery: stepUpWithRecovery,
}

function StepUpForm({ why, action, onCancel, onConfirmed }: { why: string; action: string; onCancel: () => void; onConfirmed: () => void }) {
  const [method, setMethod] = useState<StepUpMethod>('password')
  const [value, setValue] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const problem = stepUpProblem(method, value)
    if (problem) return setFault(problem)
    setBusy(true)
    setFault(null)
    try {
      await CALL[method](value.trim())
      onConfirmed()
    } catch (e) {
      setFault(stepUpFault(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Note size="body">
        {why} Confirm it is you first. This holds for a few minutes, so a second sensitive action does not ask again.
      </Note>
      <Fields>
        <Field label="Confirm with" wide>
          <Select<StepUpMethod>
            field
            label="Confirm with"
            value={method}
            onChange={(next) => {
              setMethod(next)
              setValue('')
              setFault(null)
            }}
            options={(['password', 'code', 'recovery'] as const).map((m) => [m, STEP_UP_LABEL[m]] as const)}
          />
        </Field>
        <Field label={STEP_UP_LABEL[method]} wide>
          <Input
            field
            label={STEP_UP_LABEL[method]}
            mono={method !== 'password'}
            type={method === 'password' ? 'password' : 'text'}
            autoComplete={method === 'password' ? 'current-password' : 'one-time-code'}
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel} {...blockedBy(busy && 'Wait for the check to finish.')}>
          Cancel
        </Btn>
        <Btn submit busy={busy}>
          {busy ? 'Confirming…' : action}
        </Btn>
      </FormActions>
    </form>
  )
}

export interface StepUp {
  confirm: (why: string, action: string) => Promise<boolean>
  guard: <T>(why: string, run: () => Promise<T>, action: string) => Promise<T>
}

export function useStepUp(): StepUp {
  const { openModal, closeModal } = useUi()
  const queryClient = useQueryClient()
  const confirm = (why: string, action: string) =>
    new Promise<boolean>((resolve) => {
      openModal({
        title: 'Confirm it is you',
        intent: 'check',
        size: 'sm',
        body: (
          <StepUpForm
            why={why}
            action={action}
            onCancel={() => {
              resolve(false)
              closeModal()
            }}
            onConfirmed={() => {
              resolve(true)
              closeModal()
            }}
          />
        ),
        onClose: () => resolve(false),
      })
    })
  const guard = <T,>(why: string, run: () => Promise<T>, action: string): Promise<T> =>
    guarded(
      () => confirm(why, action),
      () => queryClient.invalidateQueries({ queryKey: ['account'] }),
      run,
    )
  return { confirm, guard }
}
