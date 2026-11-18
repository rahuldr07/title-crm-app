import type { Balance } from '@/domain/leave/balance'
import { r2 } from '@/shared/lib/format'
import type { Leave, LeaveType } from '@/data/types'

const days = (n: number) => `${r2(n)} day${n === 1 ? '' : 's'}`

export const noticeText = (n: number): string =>
  n === 0 ? 'starting today' : n < 0 ? `Backdated ${days(-n)}` : `${days(n)} notice`

export function balanceLine(b: Balance, type: Pick<LeaveType, 'k' | 'annual'>, mine: readonly Leave[], at: Date): string {
  const approved = mine.filter((l) => l.type === type.k && l.st === 'approved')
  const booked = approved.filter((l) => l.from > at).reduce((a, l) => a + l.days, 0)
  const unpaid = approved.reduce((a, l) => a + (l.overBalance ?? 0), 0)
  const parts = [`${r2(b.taken - booked)} taken`, ...(booked ? [`${r2(booked)} booked`] : []), ...(b.pending ? [`${r2(b.pending)} pending`] : [])]
  return `${parts.join(' · ')}${type.annual ? ` of ${b.earned} earned` : ''}${unpaid ? ` · ${r2(unpaid)} beyond it, unpaid` : ''}`
}

const KIND_CAP: Partial<Record<LeaveType['c'], string>> = { b: 'var(--info)', v: 'var(--success)', r: 'var(--warning)', d: 'var(--destructive)' }

export const leaveCap = (type: Pick<LeaveType, 'c'>): string => KIND_CAP[type.c] ?? 'var(--primary)'
