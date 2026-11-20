import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Seg } from '@/shared/ui/Seg'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { WaitingOn } from '@/data/workflow'

export const WAIT_HINT: Readonly<Record<string, string>> = {
  hold: 'Anything else; say until when if you know',
  doc_req: 'A document is missing or cannot be read',
  fee_approval: 'A charge or fee needs a decision',
  eff_date: 'The county index has not reached the date needed',
  clarification: 'The order itself is unclear: a name, the address, the scope',
}

const WAITS_ON: readonly (readonly [WaitingOn, string])[] = [
  ['client', 'The client'],
  ['county', 'The county'],
  ['lead', 'A lead'],
]

export interface ReasonAsk {
  optional?: boolean
  waitingOn?: WaitingOn | null
}

export function ReasonForm({
  label,
  verb,
  busy,
  ask = {},
  onSend,
  onCancel,
}: {
  label: string
  verb: string
  busy: boolean
  ask?: ReasonAsk
  onSend: (reason: string, on: WaitingOn | null) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  const [on, setOn] = useState<WaitingOn | ''>(ask.waitingOn ?? '')
  const shown = ask.optional ? `${label}, optional` : label
  return (
    <Card outline padded className="grid gap-3">
      <Textarea label={shown} rows={2} autoFocus placeholder={shown} value={reason} onChange={(e) => setReason(e.target.value)} />
      {ask.waitingOn !== undefined ? (
        <div className="grid gap-1.5">
          <span className="text-13 font-semibold">Waits on</span>
          <Seg label="Waits on" options={WAITS_ON} value={on} onChange={setOn} />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Btn busy={busy} {...blockedBy(!ask.optional && !reason.trim() && 'Write the reason first; it is kept on the order.')} onClick={() => onSend(reason.trim(), on || null)}>
          {verb}
        </Btn>
        <Btn variant="ghost" onClick={onCancel}>
          Not now
        </Btn>
      </div>
    </Card>
  )
}

export type Score = '1' | '2' | '3' | '4' | '5'

const SCORES: readonly Score[] = ['1', '2', '3', '4', '5']

export function ScoreInput({ scale, defectAt, score, worker, onScore }: { scale: readonly string[]; defectAt: number; score: Score | ''; worker: string; onScore: (s: Score) => void }) {
  const options = SCORES.map((v) => [v, v, undefined, Number(v) <= defectAt ? ('danger' as const) : undefined] as const)
  const ends = `1 ${scale[0] ?? ''} to 5 ${scale[4] ?? ''}`.replace(/ +/g, ' ').trim()
  return (
    <div className="flex shrink-0 items-center gap-3 pointer-coarse:[&_[role=radio]]:min-w-11 max-[639px]:basis-full max-[639px]:flex-wrap max-[639px]:[&_[role=radio]]:min-w-11">
      <span className="text-13 font-semibold" aria-hidden>
        Score
      </span>
      <Seg fit label={`Score for ${worker}, ${ends}`} options={options} value={score} onChange={onScore} caption={score ? scale[Number(score) - 1] : ends} />
    </div>
  )
}

export function DefectInput({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return <Input id="work-defect" label="What was wrong: field and page" placeholder="What was wrong: field and page" value={value} onChange={(e) => onChange(e.target.value)} />
}

export type Delivery = 'email' | 'qualia' | 'titleflow'

export function DeliveryInput({ value, onChange }: { value: Delivery; onChange: (v: Delivery) => void }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-13 font-semibold">Delivered by</span>
      <Seg
        label="Delivered by"
        options={[
          ['email', 'Email'],
          ['qualia', 'Qualia'],
          ['titleflow', 'Titleflow'],
        ]}
        value={value}
        onChange={onChange}
      />
    </div>
  )
}
