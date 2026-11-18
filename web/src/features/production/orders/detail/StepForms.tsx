import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Input, Textarea } from '@/shared/ui/Controls'
import { Seg } from '@/shared/ui/Tabs'
import { blockedBy } from '@/shared/lib/buttonProps'

export const WAIT_HINT: Readonly<Record<string, string>> = {
  hold: 'Anything else; say until when if you know',
  doc_req: 'A document is missing or cannot be read',
  fee_approval: 'A charge or fee needs a decision',
  eff_date: 'The county index has not reached the date needed',
  clarification: 'The order itself is unclear: a name, the address, the scope',
}

export function ReasonForm({ label, verb, busy, onSend, onCancel }: { label: string; verb: string; busy: boolean; onSend: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('')
  return (
    <div className="grid gap-3 rounded-lg border border-border p-4">
      <Textarea label={label} rows={2} autoFocus placeholder={label} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Btn busy={busy} {...blockedBy(!reason.trim() && 'Write the reason first; it is kept on the order.')} onClick={() => onSend(reason.trim())}>
          {verb}
        </Btn>
        <Btn variant="ghost" onClick={onCancel}>
          Not now
        </Btn>
      </div>
    </div>
  )
}

export type Score = '1' | '2' | '3' | '4' | '5'

const SCORES: readonly Score[] = ['1', '2', '3', '4', '5']

export function ScoreInput({
  scale,
  defectAt,
  score,
  defect,
  worker,
  onScore,
  onDefect,
}: {
  scale: readonly string[]
  defectAt: number
  score: Score | ''
  defect: string
  worker: string
  onScore: (s: Score) => void
  onDefect: (text: string) => void
}) {
  const options = SCORES.map((v) => [v, v, undefined, Number(v) <= defectAt ? ('danger' as const) : undefined] as const)
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <span className="text-13 font-semibold">
          Score for {worker}, 1 Critical to 5 Good
        </span>
        <Seg label={`Score for ${worker}`} options={options} value={score} onChange={onScore} caption={score ? scale[Number(score) - 1] : 'Not scored'} />
      </div>
      {score && Number(score) <= defectAt ? (
        <Input label="What was wrong: field and page" placeholder="What was wrong: field and page" value={defect} onChange={(e) => onDefect(e.target.value)} />
      ) : null}
    </div>
  )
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
