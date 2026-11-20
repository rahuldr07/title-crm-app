import { useState } from 'react'
import { DAYS_PER_MONTH_MESSAGE, daysPerMonthOk } from '@/domain/leave/leaveStore'
import { r2 } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { Field } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Seg'

export function LeaveRateCard({
  name,
  fallback,
  override,
  refused,
  save,
}: {
  name: string
  fallback: number | null
  override: number | null
  refused: string | null
  save: (days: number | null) => Promise<string | null>
}) {
  const [mode, setMode] = useState<'default' | 'own'>(override === null ? 'default' : 'own')
  const [typed, setTyped] = useState(String(override ?? fallback ?? 1))
  const [fault, setFault] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const send = async () => {
    const n = Number(typed)
    if (mode === 'own' && (!typed.trim() || !daysPerMonthOk(n))) return setFault(DAYS_PER_MONTH_MESSAGE)
    setFault(await save(mode === 'default' ? null : n))
    setSaved(true)
  }
  if (refused) {
    const rate = override ?? fallback
    return (
      <Card>
        <CardHead title="Leave days per month" />
        <CardBody>
          <Note margin={0}>
            {rate === null ? `${name} earns the company default each month.` : `${name} earns ${r2(rate)} ${rate === 1 ? 'day' : 'days'} a month${override === null ? ' (company default)' : ''}.`}
          </Note>
        </CardBody>
      </Card>
    )
  }
  return (
    <Card>
      <CardHead title="Leave days per month" />
      <CardBody>
        <fieldset className="m-0 min-w-0 border-0 p-0">
        <Field label={`How many days ${name} earns each month`}>
          <Seg
            label="Leave days per month"
            value={mode}
            onChange={(m) => {
              setMode(m)
              setSaved(false)
            }}
            options={[
              ['default', fallback === null ? 'Company default' : `Company default (${r2(fallback)})`],
              ['own', 'A number'],
            ]}
          />
        </Field>
        {mode === 'own' ? (
          <Field label="Days a month" hint="From 0 to 30, in steps of 0.5.">
            <Input
              label="Days a month"
              mono
              inputMode="decimal"
              className="w-24"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value)
                setSaved(false)
              }}
            />
          </Field>
        ) : null}
        </fieldset>
        <Fault text={fault} />
        <div className="mt-3">
          <Btn onClick={() => void send()}>
            {saved && !fault ? 'Saved' : 'Save'}
          </Btn>
        </div>
      </CardBody>
    </Card>
  )
}
