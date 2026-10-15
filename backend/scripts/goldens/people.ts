import { STAFF, SHIFTS, SITES } from '@/data/people'
import { bankProblem, idProblem, isEmail } from '@/shared/lib/forms'
import { lateBy, mins, metres, placeOf, restCheck, worked } from '@/domain/attendance/workingDay'
import { currentTimeRules } from '@/domain/attendance/timeRules'
import { settlement } from '@/domain/payroll/settlement'
import { DEFECTS, diverge, emit, rupees, type Case } from './lib'
import { gratuity, holders as selfReview, overnight, structure } from './reference'

export function exportPeople(): void {
  const ids: Case[] = []
  const pans = ['ABCDE1234F', 'abcde1234f', ' ABCDE1234F ', 'ABCD1234F', 'ABCDE12345', 'AAAPA0000A', '']
  for (const v of pans) ids.push({ id: `pan/${v}`, input: { kind: 'pan', value: v }, output: idProblem('pan', v) === null })
  for (const v of ['123456789012', '12345678901', '1234567890123', '00000000000O', '000000000000', ''])
    ids.push({ id: `uan/${v}`, input: { kind: 'uan', value: v }, output: idProblem('uan', v) === null })
  for (const v of ['234567890123', '2345 6789 0123', '123456789012', '023456789012', '2345678901', '0000 0000 0000', ''])
    ids.push({ id: `aadhaar/${v}`, input: { kind: 'aadhaar', value: v }, output: idProblem('aadhaar', v) === null })
  emit('staff/pay_identifiers', { cases: ids })

  const banks: Case[] = []
  const accts = ['123456789', '12345678', '123456789012345678', '1234567890123456789', '000000000', '00000000000', 'abc123456789', '']
  const ifscs = ['HDFC0001234', 'hdfc0001234', 'HDFC1001234', 'XXXX0000000', 'HDFC000123', '']
  for (const acct of accts)
    for (const ifsc of ifscs)
      banks.push({ id: `${acct}/${ifsc}`, input: { account: acct, ifsc }, output: bankProblem({ acct, ifsc }) === null })
  emit('staff/bank_details', { cases: banks })

  const mails: Case[] = []
  for (const v of ['a@b.co', 'a@b', '@b.co', 'a b@c.co', ' a@b.co ', 'a@b.c.d', 'x@y.', 'UPPER@Case.COM', 'a@@b.co'])
    mails.push({ id: v, input: { email: v }, output: isEmail(v) })
  emit('staff/email', { cases: mails })

  const rules = currentTimeRules()
  const clock: Case[] = []
  const times = ['00:00', '00:30', '06:30', '09:30', '09:41', '09:45', '10:30', '15:30', '15:45', '18:30', '23:59']
  for (const a of times)
    for (const b of times) {
      const c: Case = { id: `${a}/${b}`, input: { in: a, out: b }, output: worked({ in: a, out: b, late: 0, shift: 'day', where: '', inside: true, acc: null }) }
      clock.push(mins(b) < mins(a) ? diverge(c, overnight(mins(a), mins(b)), DEFECTS.overnight) : c)
    }
  emit('attendance/worked_minutes', { cases: clock })

  const late: Case[] = []
  for (const shift of SHIFTS)
    for (const arrive of ['06:00', '06:30', '06:40', '06:41', '07:30', '09:30', '09:40', '09:41', '10:30', '15:30', '15:40', '15:41', '16:30', '00:10'])
      late.push({
        id: `${shift.k}/${arrive}`,
        input: { shift_start: shift.from, shift_end: shift.to, shift_minutes: (mins(shift.to) - mins(shift.from) + 1440) % 1440, arrive, grace: rules.lateGraceMins },
        output: lateBy(arrive, shift),
      })
  emit('attendance/late_minutes', { cases: late })

  const rest: Case[] = []
  for (const [i, o, b] of [
    ['09:30', '14:00', 0],
    ['09:30', '14:30', 0],
    ['09:30', '14:30', 29],
    ['09:30', '14:30', 30],
    ['09:30', '18:30', 0],
    ['09:30', '18:30', 45],
    ['09:30', '19:30', 30],
    ['15:30', '00:30', 0],
    ['15:30', '00:30', 30],
  ] as const)
    rest.push({
      id: `${i}/${o}/${b}`,
      input: { in: i, out: o, break_minutes: b, rest_after_minutes: rules.restAfterMins, rest_minutes: rules.restMins },
      output: restCheck({ in: i, out: o, late: 0, shift: 'day', where: '', inside: true, acc: null, breakMins: b }, '12:00')?.ok ?? null,
    })
  emit('attendance/rest_check', { cases: rest })

  const places: Case[] = []
  const fixes: [string, number, number][] = [
    ['at_blr', 12.9279, 77.6271],
    ['blr_200m', 12.9297, 77.6271],
    ['blr_240m', 12.93006, 77.6271],
    ['blr_300m', 12.9306, 77.6271],
    ['at_hyd', 17.4435, 78.3772],
    ['far', 28.6139, 77.209],
    ['equator', 0, 0],
  ]
  for (const [name, lat, lng] of fixes) {
    const r = placeOf({ lat, lng, acc: 5 }, null)
    places.push({
      id: name,
      input: { latitude: lat, longitude: lng, sites: SITES.map((s) => ({ key: s.k, latitude: s.lat, longitude: s.lng, radius_metres: s.radius })) },
      output: { inside: r.inside, site: r.inside ? SITES.find((s) => s.n === r.where)?.k ?? null : null },
    })
  }
  emit('attendance/place', { cases: places })

  const dist: Case[] = []
  for (const [a, b] of [
    [[12.9279, 77.6271], [17.4435, 78.3772]],
    [[0, 0], [0, 1]],
    [[51.5, -0.12], [48.85, 2.35]],
    [[12.9279, 77.6271], [12.9279, 77.6271]],
  ] as const)
    dist.push({ id: `${a}/${b}`, input: { a, b }, output: metres(a[0], a[1], b[0], b[1]) })
  emit('attendance/distance', { cases: dist })

  const settle: Case[] = []
  for (const p of STAFF.filter((x) => x.ctc && x.doj)) {
    const s = settlement(p)
    const [m, d, y] = p.doj.split('/').map(Number)
    const exact = gratuity(structure(p.ctc ?? 0).basic, new Date(Date.UTC(y!, m! - 1, d!)), new Date(Date.UTC(2026, 7, 3)))
    settle.push(
      diverge(
        {
          id: p.id,
          input: { person: p.id, ctc: String(p.ctc), joined: p.doj, on: '2026-08-03' },
          output: {
            completed_years: s.yrs === null ? null : Math.floor(s.yrs),
            gratuity: rupees(s.lines[2]?.[1] ?? 0),
          },
        },
        { completed_years: exact.years, gratuity: String(exact.amount) },
        DEFECTS.gratuityYears,
      ),
    )
  }
  emit('payroll/settlement', { cases: settle })
}
