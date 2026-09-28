import type { LoanPayment, LoanRecord, Person } from '@/data/types'
import { outstanding, scheduleFor } from '@/domain/loans/loans'
import { findPerson } from '@/domain/people/roster'

export const loanRows = (list: readonly LoanRecord[], staff: readonly Person[], payments: LoanPayment[]) =>
  list.map((l) => {
    const due = scheduleFor(l, payments).find((r) => r.status === 'due')
    const month = l.takenOn && due ? l.takenOn.getFullYear() * 12 + l.takenOn.getMonth() + due.seq : undefined
    return { l, person: findPerson(staff, l.who), balance: outstanding(l), next: due?.due, month }
  })
