import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'
import { useUi } from '@/shared/ui/UiProvider'
import { stepUpWithCode, stepUpWithPassword, stepUpWithRecovery } from '@/domain/people/staff.api'
import { STEP_UP_LABEL, needsStepUp, stepUpFault, stepUpProblem, type StepUpMethod } from '@/domain/people/stepUp'

const CALL: Record<StepUpMethod, (value: string) => Promise<unknown>> = {
  password: stepUpWithPassword,
  code: stepUpWithCode,
  recovery: stepUpWithRecovery,
}

function StepUpForm({ why, onCancel, onConfirmed }: { why: string; onCancel: () => void; onConfirmed: () => void }) {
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
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Note plain size="body">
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
        <Btn variant="ghost" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit disabled={busy}>
          {busy ? 'Confirming…' : 'Confirm'}
        </Btn>
      </FormActions>
    </form>
  )
}

export interface StepUp {
  confirm: (why: string) => Promise<boolean>
  guard: <T>(why: string, run: () => Promise<T>) => Promise<T>
}

export function useStepUp(): StepUp {
  const { openModal, closeModal } = useUi()
  const queryClient = useQueryClient()
  const confirm = (why: string) =>
    new Promise<boolean>((resolve) => {
      openModal({
        title: 'Confirm it is you',
        body: (
          <StepUpForm
            why={why}
            onCancel={() => {
              closeModal()
              resolve(false)
            }}
            onConfirmed={() => {
              closeModal()
              resolve(true)
            }}
          />
        ),
      })
    })
  const guard = async <T,>(why: string, run: () => Promise<T>): Promise<T> => {
    try {
      return await run()
    } catch (e) {
      if (!needsStepUp(e)) throw e
      const ok = await confirm(why)
      if (!ok) throw e
      await queryClient.invalidateQueries({ queryKey: ['account'] })
      return await run()
    }
  }
  return { confirm, guard }
}
