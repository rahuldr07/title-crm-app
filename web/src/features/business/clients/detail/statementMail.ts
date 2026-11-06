import { fmtDate, money } from '@/shared/lib/format'
import type { Statement } from '@/domain/invoices/statement'
import type { Client } from '@/data/types'

export function statementMail(c: Pick<Client, 'n' | 'e' | 'terms'>, s: Statement, today: Date): string {
  const subject = `Statement of account — ${c.n} — ${fmtDate(today)}`
  const body = [
    'Hello,',
    '',
    `As of ${fmtDate(today)}, ${money(s.owed)} is owed on your account${s.overdue ? `, of which ${money(s.overdue)} is past due` : ''}. Terms: ${c.terms}.`,
    '',
    ...s.open.map((o) => `${o.i.id} (${o.i.m}): ${money(o.bal)} due ${fmtDate(o.due)}${o.late ? `, ${o.late} days past due` : ''}`),
    '',
    'Thank you.',
  ].join('\n')
  return `mailto:${c.e.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
