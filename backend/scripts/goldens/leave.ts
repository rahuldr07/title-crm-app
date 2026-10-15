import { LEAVETYPES } from '@/data/hrms'
import { leaveBalance } from '@/domain/leave/balance'
import { setClock } from '@/shared/lib/clock'
import type { Leave } from '@/data/types'
import { DEFECTS, diverge, emit, joinWhy, NOW, type Case } from './lib'
import { leaveBalance as ref } from './reference'

const request = (who: string, type: string, st: Leave['st'], days: number, from: Date): Leave => ({
  id: `${who}${type}${st}${from.getTime()}`, who, type, st, days, from, to: from, reason: '', by: null, at: null,
})

export function exportLeave(): void {
  const cases: Case[] = []
  const scenarios: [string, Leave[], string][] = [
    ['none', [], '2026-01-01'],
    ['taken_3', [request('p', 'pl', 'approved', 3, new Date(2026, 4, 4))], '2026-01-01'],
    ['pending_2', [request('p', 'pl', 'pending', 2, new Date(2026, 8, 4))], '2026-01-01'],
    ['mixed', [request('p', 'pl', 'approved', 5, new Date(2026, 3, 4)), request('p', 'pl', 'pending', 2, new Date(2026, 8, 4)), request('p', 'cl', 'approved', 1, new Date(2026, 5, 4)), request('p', 'cl', 'rejected', 4, new Date(2026, 5, 9))], '2026-01-01'],
    ['overdrawn', [request('p', 'pl', 'approved', 12, new Date(2026, 1, 4)), request('p', 'sl', 'approved', 9, new Date(2026, 2, 4))], '2026-01-01'],
    ['other_person', [request('q', 'pl', 'approved', 3, new Date(2026, 4, 4))], '2026-01-01'],
    ['half_days', [request('p', 'cl', 'approved', 0.5, new Date(2026, 4, 4)), request('p', 'cl', 'approved', 0.5, new Date(2026, 4, 5))], '2026-01-01'],
    ['last_year', [request('p', 'pl', 'approved', 4, new Date(2025, 5, 4))], '2025-01-01'],
  ]
  const types = LEAVETYPES.filter((t) => t.k !== 'lop' && t.k !== 'co')
  for (const month of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    setClock(() => new Date(2026, month - 1, 15, 12))
    for (const [name, requests, joined] of scenarios) {
      const b = leaveBalance('p', requests, LEAVETYPES)
      const output = Object.fromEntries(
        types.map((t) => {
          const v = b[t.k]!
          return [t.k, { earned: String(v.earned), taken: String(v.taken), pending: String(v.pending), left: String(v.left) }]
        }),
      )
      const own = requests.filter((r) => r.who === 'p').map((r) => ({ type: r.type, status: r.st, days: r.days, year: r.from.getFullYear() }))
      const python = Object.fromEntries(
        types.map((t) => {
          const r = ref(t.annual, t.carry, t.k, Number(joined.slice(0, 4)), 2026, month, own)
          return [t.k, { earned: String(r.earned), taken: String(r.taken), pending: String(r.pending), left: String(r.left) }]
        }),
      )
      const reasons: string[] = []
      for (const t of types) {
        const a = output[t.k] as Record<string, string>
        const z = python[t.k] as Record<string, string>
        if (a.earned !== z.earned) reasons.push(DEFECTS.leaveRounding)
        if (a.taken !== z.taken || (a.earned === z.earned && a.left !== z.left)) reasons.push(DEFECTS.leaveYear)
      }
      cases.push(
        diverge(
          {
            id: `${month}/${name}`,
            input: {
              today: `2026-${String(month).padStart(2, '0')}-15`,
              joined,
              year_start_month: 1,
              types: types.map((t) => ({ code: t.k, days_per_year: t.annual, carry: t.carry })),
              requests: requests.map((r) => ({ type: r.type, status: r.st, days: r.days, on: r.from.toISOString().slice(0, 10), person: r.who })),
            },
            output,
          },
          python,
          joinWhy(...reasons),
        ),
      )
    }
  }
  setClock(() => new Date(NOW))
  emit('leave/balance', { cases })
}
