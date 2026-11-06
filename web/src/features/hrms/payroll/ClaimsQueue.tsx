import { Btn } from '@/shared/ui/Button'
import { SectionHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { useSession } from '@/domain/auth/SessionProvider'
import { decideClaim, useClaims } from '@/domain/payroll/claims'
import { whoName } from '@/domain/people/roster'
import { inr } from '@/domain/company/money'

export function ClaimsQueue({ month }: { month: string }) {
  const { me } = useSession()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const waiting = useClaims().filter((c) => c.mn === month && c.st === 'pending')
  if (!waiting.length) return null
  const decide = (id: string, who: string, st: 'approved' | 'rejected') => {
    if (refuse(decideClaim(me, id, st))) toast({ title: st === 'approved' ? 'Claim approved' : 'Claim declined', rec: whoName(who), ...(st === 'approved' ? { text: `On the ${month} payslip.` } : {}) })
  }
  return (
    <>
      <SectionHead>Reimbursement claims waiting · {waiting.length}</SectionHead>
      <Fault text={fault} />
      <List>
        {waiting.map((c) => (
          <ListItem
            key={c.id}
            title={`${whoName(c.who)} · ${inr(c.amt)}`}
            detail={c.what}
            right={
              <span className="flex flex-wrap gap-1.5">
                <Btn variant="outline" size="sm" onClick={() => decide(c.id, c.who, 'rejected')}>Decline</Btn>
                <Btn size="sm" onClick={() => decide(c.id, c.who, 'approved')}>Approve</Btn>
              </span>
            }
          />
        ))}
      </List>
      <Note top={8}>An approved claim is paid on top of net pay this month and is not taxed. Approve or decline before the run is approved; after that a claim waits for next month.</Note>
    </>
  )
}
