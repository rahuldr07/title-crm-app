import { downloadText } from '@/shared/lib/csv'
import { payslipCsv } from '@/domain/payroll/payroll.map'
import type { WirePayslip } from '@/domain/payroll/payroll.api'

const cell = (v: string | number | null | undefined): string => {
  const t = v === null || v === undefined ? '' : String(v)
  const safe = /^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t) ? `'${t}` : t
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function downloadPayslip(p: WirePayslip, company: string): string {
  const name = `payslip-${p.name.replace(/\s+/g, '-')}-${p.month}.csv`
  const text = payslipCsv(p, company)
    .map((r) => r.map(cell).join(','))
    .join('\r\n')
  downloadText(name, `\u{FEFF}${text}`)
  return name
}
