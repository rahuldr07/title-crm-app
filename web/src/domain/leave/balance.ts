import { useMemo } from 'react'
import { currentLeave, currentLeavePolicy, currentLeaveRates, currentLeaveTypes, compOffEarned, useLeave, useLeaveRates, useLeavePolicy, useLeaveTypes } from './leaveStore'
import { now } from '@/shared/lib/clock'
import type { Leave, LeavePolicy, LeaveType } from '@/data/types'

export interface Balance {
  earned: number
  taken: number
  pending: number
  left: number
  annual: number
}

export const earnsMonthly = (t: Pick<LeaveType, 'monthly'>): boolean => !!t.monthly

export const annualOf = (t: Pick<LeaveType, 'monthly' | 'annual'>, rate: number): number => (earnsMonthly(t) ? rate * 12 : t.annual)

export const daysPerMonthOf = (
  pid: string,
  policy: Pick<LeavePolicy, 'daysPerMonth'> = currentLeavePolicy(),
  rates: Readonly<Record<string, number>> = currentLeaveRates(),
): number => rates[pid] ?? policy.daysPerMonth

export function leaveBalance(
  pid: string,
  requests: readonly Leave[] = currentLeave(),
  types: readonly LeaveType[] = currentLeaveTypes(),
  rate: number = daysPerMonthOf(pid),
): Record<string, Balance> {
  const out: Record<string, Balance> = {}
  const mine = requests.filter((l) => l.who === pid)
  const days = (k: string, st: string) => mine.filter((l) => l.type === k && l.st === st).reduce((a, l) => a + l.days, 0)
  types.forEach((t) => {
    const taken = days(t.k, 'approved')
    const pending = days(t.k, 'pending')
    const annual = annualOf(t, rate)
    const earned = t.k === 'co' ? compOffEarned(pid) : Math.round((annual * (now().getMonth() + 1)) / 12)
    out[t.k] = { earned, taken, pending, left: Math.max(0, earned - taken - pending), annual }
  })
  return out
}

export function useLeaveBalance(pid: string): Record<string, Balance> {
  const requests = useLeave()
  const types = useLeaveTypes()
  const policy = useLeavePolicy()
  const rates = useLeaveRates()
  return useMemo(() => leaveBalance(pid, requests, types, daysPerMonthOf(pid, policy, rates)), [pid, requests, types, policy, rates])
}
