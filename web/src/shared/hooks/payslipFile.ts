import { downloadText } from '@/shared/lib/csv'
import type { Toast } from '@/shared/ui/toasts'
import { payslipCsv } from '@/domain/payroll/payroll.map'
import type { WirePayslip } from '@/domain/payroll/payroll.api'

const cell = (v: string | number | null | undefined): string => {
  const t = v === null || v === undefined ? '' : String(v)
  const safe = /^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t) ? `'${t}` : t
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function downloadPayslip(p: WirePayslip, company: string): string {
  const name = `payslip-${p.name.replace(/\s+/g, '-')}-${p.month}${p.live ? '-DRAFT' : ''}.csv`
  const text = [...(p.live ? [['DRAFT — not final']] : []), ...payslipCsv(p, company)]
    .map((r) => r.map(cell).join(','))
    .join('\r\n')
  downloadText(name, `\u{FEFF}${text}`)
  return name
}

export async function savePayslip(
  toast: Toast,
  refuse: (refused: string | null) => boolean,
  load: () => Promise<{ error: string | null; refused?: string | null; value?: WirePayslip | undefined }>,
  company: string,
  rec: string,
): Promise<void> {
  const out = await load()
  if (!refuse(out.refused ?? null)) return
  if (out.error || !out.value) return toast({ tone: 'err', title: 'The payslip could not be saved', rec, text: out.error ?? 'The payslip could not be read.' })
  try {
    toast({ title: 'Payslip saved', rec, text: downloadPayslip(out.value, company) })
  } catch {
    toast({ tone: 'err', title: 'The payslip could not be saved', rec, text: 'The file could not be written. Try again.' })
  }
}
