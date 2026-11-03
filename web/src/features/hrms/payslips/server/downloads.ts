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
  const name = `payslip-${p.name.replace(/\s+/g, '-')}-${p.month}.csv`
  const text = payslipCsv(p, company)
    .map((r) => r.map(cell).join(','))
    .join('\r\n')
  downloadText(name, `\u{FEFF}${text}`)
  return name
}

export function savePayslip(
  toast: Toast,
  load: () => Promise<{ error: string | null; value?: WirePayslip | undefined }>,
  company: string,
  rec: string,
): void {
  toast
    .promise(
      async () => {
        const out = await load()
        if (out.error || !out.value) throw new Error(out.error ?? 'The payslip could not be read.')
        return downloadPayslip(out.value, company)
      },
      {
        loading: { title: 'Preparing the payslip', rec },
        success: (name) => ({ title: 'Payslip saved', rec, text: name }),
        error: (e) => ({ title: 'The payslip could not be saved', rec, text: e instanceof Error ? e.message : 'Try again.' }),
      },
    )
    .catch(() => undefined)
}
