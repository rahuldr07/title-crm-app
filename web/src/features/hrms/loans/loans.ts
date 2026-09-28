import type { LoanPayment, LoanRecord, Person } from '@/data/types'
import { outstanding, scheduleFor } from '@/domain/loans/loans'
import { findPerson } from '@/domain/people/roster'

export const loanRows = (list: readonly LoanRecord[], staff: readonly Person[], payments: LoanPayment[]) =>
  list.map((l) => {
    const due = scheduleFor(l, payments).find((r) => r.status === 'due')
    return { l, person: findPerson(staff, l.who), balance: outstanding(l), next: due?.due, month: due && +due.on }
  })
