import { Refusal } from '@/shared/lib/refusal'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { DECIDED } from '@/domain/loans/loans.map'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { LNKIND } from '@/data/loans'
import { inr } from '@/domain/company/money'
import { outstanding, statusAfter, type LoanAction } from '@/domain/loans/loans'
import { now } from '@/shared/lib/clock'
import { whoName } from '@/domain/people/roster'
import { approveLoans, decideLoan } from '@/domain/loans/loanStore'
import type { LoanRecord } from '@/data/types'
import { labelOf, monthLabel } from '@/shared/lib/format'

const firstMonth = (): string => monthLabel(new Date(now().getFullYear(), now().getMonth() + 1, 1))

const VERB: Record<LoanAction, string> = {
  approve: 'Approve',
  reject: 'Decline',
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
      body: `${action === 'approve' ? `Becomes active today. The first instalment comes off the ${firstMonth()} payslip.` : ''}${action === 'reject' ? 'The request is closed with no amount paid out.' : ''}${action === 'pause' ? 'Stops recovering until resumed. The balance owed does not change.' : ''}${action === 'resume' ? 'Recovery starts again from the next payroll run.' : ''}`,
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
        const back: Partial<Record<LoanAction, LoanAction>> = { pause: 'resume', resume: 'pause' }
        const undo = back[action]
        toast({
          title: `Loan ${DECIDED[action]}`,
          rec: who,
          ...(undo ? { action: { label: 'Undo', undo: true, on: () => void refuse(((o) => (o.ok ? null : o.reason))(decideLoan(me, loan.id, undo))) } } : {}),
        })
      },
    })
  }
  const approveAll = (loans: LoanRecord[]) =>
    ask({
      intent: 'check',
      title: `Approve all ${loans.length} requests?`,
      body: `Each becomes active today. The first instalments come off the ${firstMonth()} payslips.`,
      facts: loans.map((l) => [whoName(l.who), `${labelOf(LNKIND, l.kind)[0]} · ${inr(l.amt)}`] as [string, string]),
      confirm: `Approve ${loans.length}`,
      cancel: 'Cancel',
      onConfirm: () => {
        const out = approveLoans(me, loans.map((l) => l.id))
        const why = out.refused.map((r) => `${whoName(loans.find((l) => l.id === r.id)?.who ?? '')}: ${r.reason}.`).join(' ')
        if (!out.approved.length) throw new Refusal(`None were approved. ${why}`)
        refuse(out.refused.length ? `Approved ${out.approved.length}; ${out.refused.length} not approved. ${why}` : null)
        toast({ title: `Approved ${out.approved.length}` })
      },
    })
  return [confirm, fault, approveAll] as const
}
