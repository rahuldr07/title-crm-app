import { useStageName } from '@/domain/company/naming'
import { ListItem } from '@/shared/ui/List'
import { Card, Label } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { QC_FIX } from '@/data/quality'
import { Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

export function DepartmentFaults({ dept, top }: { dept: string; top: [reason: string, count: number][] }) {
  const stageName = useStageName()
  return (
    <>
      <SectionHead id="mfDept">Your department</SectionHead>
      <Card padded>
        <Label>What {stageName(dept)} keeps losing marks on</Label>
        {top.length ? (
          top.map(([reason, n]) => (
            <ListItem
              key={reason}
              icon={<span className={cx(n > 2 ? 'text-warning-strong' : '', 'text-base')}>{n > 2 ? '⚑' : '○'}</span>}
              title={<span className="text-sm">{reason}</span>}
              detail={`${n} across the department${QC_FIX[reason] ? ` — ${QC_FIX[reason]}` : ''}`}
              right={<span className="font-mono tabular-nums">{n}</span>}
            />
          ))
        ) : (
          <Note margin={0}>
            Nothing recurring in {stageName(dept)}.
          </Note>
        )}
        <Note top={12}>
          The same mistake made by different people is a process problem, not a person
          problem — it usually means a step is missing from how the work is set up rather
          than from how it is done.
        </Note>
      </Card>
    </>
  )
}
