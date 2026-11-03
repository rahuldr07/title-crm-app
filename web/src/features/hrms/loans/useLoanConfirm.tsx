import { Refusal } from '@/shared/lib/refusal'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { DECIDED } from '@/domain/loans/loans.map'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { LNKIND } from '@/data/loans'
import { inr } from '@/domain/company/money'
import { outstanding, statusAfter, type LoanAction } from '@/domain/loans/loans'
import { whoName } from '@/domain/people/roster'
import { decideLoan } from '@/domain/loans/loanStore'
import type { LoanRecord } from '@/data/types'
import { labelOf } from '@/shared/lib/format'

const VERB: Record<LoanAction, string> = {
  approve: 'Approve',
  reject: 'Reject',
  pause: 'Pause',
  resume: 'Resume',
}

export function useLoanConfirm() {
  const { me } = useSession()
  const { toast } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()

  const confirm = (action: LoanAction, loan: LoanRecord) => {
    const result = statusAfter(loan, action, me.id)
    if (!refuse(result.ok ? null : result.reason)) return
    const who = whoName(loan.who)
    ask({
      intent: action === 'reject' ? 'loss' : 'check',
      title: `${VERB[action]} ${who}’s ${labelOf(LNKIND, loan.kind)[0].toLowerCase()}?`,
      body: `${action === 'approve' ? 'Becomes active and starts recovering from the next payroll run.' : ''}${action === 'reject' ? 'The request is closed with no amount disbursed.' : ''}${action === 'pause' ? 'Stops recovering until resumed. The balance owed does not change.' : ''}${action === 'resume' ? 'Recovery starts again from the next payroll run.' : ''}`,
      facts: [
        ['Principal', inr(loan.amt)],
        ['EMI', inr(loan.emi)],
        ['Outstanding', inr(outstanding(loan))],
      ],
      confirm: `${VERB[action]} ${who}’s loan`,
      cancel: 'Cancel',
      onConfirm: () => {
        const outcome = decideLoan(me, loan.id, action)
        if (!outcome.ok) throw new Refusal(outcome.reason)
        toast({ title: `Loan ${DECIDED[action]}`, rec: who })
      },
    })
  }
  return [confirm, fault] as const
}
