import { useStageName } from '@/domain/company/naming'
import { List, ListItem } from '@/shared/ui/List'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { QC_FIX } from '@/data/quality'
import { Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

export function DepartmentFaults({ dept, top }: { dept: string; top: [reason: string, count: number][] }) {
  const stageName = useStageName()
  return (
    <Card id="mfDept" top={16}>
      <CardHead title={`What ${stageName(dept)} keeps losing marks on`} />
      {top.length ? (
        <List bare>
          {top.map(([reason, n]) => (
            <ListItem
              key={reason}
              icon={<span className={cx(n > 2 ? 'text-warning-text' : '', 'text-base')}>{n > 2 ? '⚑' : '○'}</span>}
              title={<span className="text-sm">{reason}</span>}
              detail={`${n} across the department${QC_FIX[reason] ? ` — ${QC_FIX[reason]}` : ''}`}
              right={<span className="font-mono tabular-nums">{n}</span>}
            />
          ))}
        </List>
      ) : null}
      <CardBody>
        <Note margin={0}>
          {top.length ? '' : `Nothing recurring in ${stageName(dept)}. `}The same mistake made by different people is a process problem, not a person problem — it usually means a
          step is missing from how the work is set up rather than from how it is done.
        </Note>
      </CardBody>
    </Card>
  )
}
