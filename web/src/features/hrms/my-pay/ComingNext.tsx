import { Card, Label } from '@/shared/ui/Card'
import type { ComingRow } from './myPay'
import { useVariant } from '@/shared/lib/appearance'
import { OriginalComingNext } from './original/ComingNext'

type ComingNextProps = { month: string; rows: readonly ComingRow[]; show: (amount: number) => string; before?: string | undefined }

export function ComingNext(p: ComingNextProps) {
  return useVariant() === 'reference' ? <ReferenceComingNext {...p} /> : <OriginalComingNext {...p} />
}

function ReferenceComingNext({ month, rows, show, before }: ComingNextProps) {
  if (!rows.length) return null
  return (
    <div className="grid gap-(--gap) min-[640px]:grid-cols-2">
      <Card padded>
        <Label>Upcoming payroll</Label>
        {before ? <p className="m-0 mt-2 text-sm font-semibold">{before}</p> : null}
        <p className="m-0 mt-1 text-13 text-ink2">Expected on the {month} payslip.</p>
      </Card>
      {rows.map((r) => (
        <Card key={r.id} padded>
          <Label>{r.title}</Label>
          <p className="m-0 mt-2 text-xl font-semibold">{r.amount === undefined ? r.detail : `${r.sign ?? ''} ${show(r.amount)}`.trim()}</p>
          {r.amount === undefined ? null : <p className="m-0 mt-1 text-13 text-ink2">{r.detail}</p>}
        </Card>
      ))}
    </div>
  )
}
