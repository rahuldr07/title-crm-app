import { LNKIND } from '@/data/loans'
import type { Claim, Leave, LoanRecord, Person, Regularisation, Swap } from '@/data/types'
import type { Overtime } from '@/data/hrms'
import { minutesText } from '@/domain/attendance/attendance.map'
import { leaveDays, leaveUseText } from '@/domain/attendance/month'
import { decideCorrection, decideSwap } from '@/domain/attendance/timeclock'
import { decidesOwn } from '@/domain/auth/permissions'
import { inr } from '@/domain/company/money'
import { stageName } from '@/domain/company/naming'
import { leaveBalance } from '@/domain/leave/balance'
import { leaveCheck, leaveSpan, managerOf, onLeaveOn } from '@/domain/leave/leave'
import { currentLeave, currentLeavePolicy, currentLeaveTypes, decideLeave } from '@/domain/leave/leaveStore'
import { decideLoan } from '@/domain/loans/loanStore'
import { decideClaim } from '@/domain/payroll/claims'
import { decideOvertime } from '@/domain/payroll/overtime'
import { personById, whoName } from '@/domain/people/roster'
import { fmtDate, fmtUsDate, labelOf, monthLabel, parseUsDate, r2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { fact, firstPayslip, sorted, type Approvals, type Found } from './approvals'

const days = (n: number) => `${r2(n)} day${n === 1 ? '' : 's'}`

const said = (text: string) => (text.trim() ? { note: text.trim() } : {})

const verdict = (d: 'approved' | 'declined') => (d === 'approved' ? 'approved' : 'rejected')

function leaveRow(l: Leave, me: Person): Found {
  const person = personById(l.who)
  const check = leaveCheck(l.who, l.type, l.days, l.from, l.to)
  const policy = currentLeavePolicy()
  const type = currentLeaveTypes().find((t) => t.k === l.type)
  const bal = leaveBalance(l.who)[l.type]
  const counted = !!type && !!bal && (type.annual > 0 || l.type === 'co')
  const ahead = currentLeave().filter((x) => x.who === l.who && x.type === l.type && x.st === 'pending' && x.id < l.id).reduce((a, x) => a + x.days, 0)
  const had = bal ? Math.max(0, bal.earned - bal.taken - ahead) : 0
  const off = leaveDays({ ...l, overBalance: l.overBalance ?? (counted ? Math.max(0, l.days - had) : 0) })
  const unpaid = r2(off.reduce((a, d) => a + d.unpaid, 0))
  const lastUnpaid = off.findLast((d) => d.unpaid > 0)
  const notice = l.shortNotice ?? check.notice
  const short = l.shortNotice != null || (check.notice >= 0 && check.notice < policy.noticeDays)
  const cover = check.cover
  const also = check.clash.map((c) => whoName(c.who)).join(', ')
  const manager = managerOf(person)
  return {
    id: `leave:${l.id}`,
    kind: 'leave',
    whoId: l.who,
    who: whoName(l.who),
    label: type?.n ?? 'Leave',
    fact: `${leaveSpan(l)} · ${leaveUseText(l.from, l.to, l.days, 'their')}`,
    facts: [
      ...fact('Cover', cover && `${stageName(cover.dep)} would be at ${cover.left} of ${cover.team}${also ? ` · with ${also} also off` : ''}.${check.short > 0 ? ` The minimum is ${policy.minCover}.` : ''}`),
      ...fact('Balance', counted && type && `${r2(had)} ${type.n.toLowerCase()} day${had === 1 ? '' : 's'} now · ${r2(Math.max(0, had - (l.days - unpaid)))} left after`),
      ...fact('Unpaid', unpaid > 0 && lastUnpaid && `${days(unpaid)} unpaid, on the ${monthLabel(lastUnpaid.d)} payslip`),
      ...fact('Notice', notice >= 0 && (notice === 0 ? 'Starts today' : `Asked ${days(notice)} ahead`)),
      ...fact('Usually approves', manager && `${manager.n}${manager.id === me.id ? ' (you)' : ''}`),
    ],
    ...said(l.reason),
    flags: [...(check.short > 0 ? ['Cover below minimum'] : []), ...(short ? ['Short notice'] : []), ...(unpaid > 0 ? [`${days(unpaid)} unpaid`] : [])],
    clean: !(check.short > 0 || short || unpaid > 0),
    decide: (d) => Promise.resolve(decideLeave(me, l.id, verdict(d))),
  }
}

const correctionRow = (r: Regularisation, me: Person): Found => ({
  id: `correction:${r.id}`,
  kind: 'correction',
  whoId: r.who,
  who: whoName(r.who),
  label: 'Attendance correction',
  fact: `${fmtDate(r.d)} · ${r.ask}${r.place ? ` · worked from ${r.place}` : ''}`,
  facts: fact('Recorded', r.was),
  flags: [],
  clean: false,
  decide: (d) => Promise.resolve(decideCorrection(me, r.id, verdict(d))),
})

function swapRow(x: Swap, me: Person): Found {
  const day = parseUsDate(x.d)
  const away = [x.from, x.to].filter((id) => !Number.isNaN(day.getTime()) && onLeaveOn(id, day)).map((id) => `${whoName(id)} is on leave that day`)
  return {
    id: `swap:${x.id}`,
    kind: 'swap',
    whoId: x.from,
    who: whoName(x.from),
    label: 'Shift swap',
    fact: `${fmtUsDate(x.d)} · ${whoName(x.to)} covers`,
    facts: [['Cover', `${whoName(x.to)} takes ${fmtUsDate(x.d)}`]],
    ...said(x.why),
    flags: away,
    clean: !away.length,
    decide: (d) => Promise.resolve(decideSwap(me, x.id, verdict(d))),
  }
}

const overtimeRow = (o: Overtime, me: Person): Found => ({
  id: `overtime:${o.id}`,
  kind: 'overtime',
  whoId: o.who,
  who: whoName(o.who),
  label: 'Overtime',
  fact: `${fmtUsDate(o.d)} · ${minutesText(o.mins)}`,
  facts: [['Worked', `${minutesText(o.mins)} on ${fmtUsDate(o.d)}`]],
  ...said(o.why),
  flags: [],
  clean: true,
  decide: (d) => Promise.resolve(decideOvertime(me, o.id, verdict(d))),
})

function loanRow(l: LoanRecord, me: Person): Found {
  const count = l.emi > 0 ? Math.ceil(l.amt / l.emi) : 0
  return {
    id: `loan:${l.id}`,
    kind: 'loan',
    whoId: l.who,
    who: whoName(l.who),
    label: labelOf(LNKIND, l.kind)[0],
    fact: `${inr(l.amt)} · ${count} instalment${count === 1 ? '' : 's'}`,
    facts: [['Recovery', `${inr(l.emi)} a month, from the ${firstPayslip(now())} payslip`]],
    ...said(l.note),
    flags: [],
    clean: false,
    decide: (d) => Promise.resolve(((o) => (o.ok ? null : o.reason))(decideLoan(me, l.id, d === 'approved' ? 'approve' : 'reject'))),
  }
}

const claimRow = (c: Claim, me: Person): Found => ({
  id: `claim:${c.id}`,
  kind: 'claim',
  whoId: c.who,
  who: whoName(c.who),
  label: 'Reimbursement claim',
  fact: `${inr(c.amt)} · ${c.what}`,
  facts: [['Payslip', `Paid with ${c.mn}`]],
  flags: [],
  clean: false,
  decide: (d) => Promise.resolve(decideClaim(me, c.id, verdict(d))),
})

export interface Stores {
  leave: readonly Leave[]
  corrections: readonly Regularisation[]
  swaps: readonly Swap[]
  overtime: readonly Overtime[]
  loans: readonly LoanRecord[]
  claims: readonly Claim[]
}

export function seedRows(me: Person, can: (cap: string) => boolean, s: Stores): Approvals {
  const place = (parties: string[]) => (decidesOwn(parties, me.id) ? 'mine' : 'waiting')
  const leave = can('leave.approve')
  const time = can('attendance.approve')
  const money = can('pricing')
  return sorted(
    [
      ...(leave ? s.leave.filter((l) => l.st === 'pending').map((l) => [leaveRow(l, me), place([l.who])] as const) : []),
      ...(time ? s.corrections.filter((r) => r.st === 'pending').map((r) => [correctionRow(r, me), place([r.who])] as const) : []),
      ...(time ? s.overtime.filter((o) => o.st === 'pending').map((o) => [overtimeRow(o, me), place([o.who])] as const) : []),
      ...(time ? s.swaps.filter((x) => x.st === 'pending').map((x) => [swapRow(x, me), place([x.from, x.to])] as const) : []),
      ...(money ? s.loans.filter((l) => l.st === 'requested').map((l) => [loanRow(l, me), place([l.who])] as const) : []),
      ...(money ? s.claims.filter((c) => c.st === 'pending').map((c) => [claimRow(c, me), place([c.who])] as const) : []),
    ],
    managerOf(me)?.n,
  )
}
