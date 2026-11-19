import { useMemo } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import type { Person } from '@/data/types'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import type { Payslip } from '@/domain/payroll/payroll'
import { runOf } from '@/domain/payroll/payruns'
import {
  payslipFileStem,
  payslipRows,
  registerFileStem,
  registerRows,
} from '@/domain/payroll/payrollCsv'

export interface PayslipDownloads {
  payslip: (person: Person, month: string) => void
  register: (month: string, list: Payslip[]) => void
}

export function usePayslipDownloads(): PayslipDownloads {
  const { toast } = useUi()
  const { tenant } = useSession()

  return useMemo(
    () => ({
      payslip: (person: Person, month: string) => {
        const draft = !runOf(month)?.published
        const rows = payslipRows(person, month, tenant.name)
        const out = downloadCSV(
          csvName(`${payslipFileStem(person, month)}${draft ? '-DRAFT' : ''}`),
          draft ? [['DRAFT — not final'], ...rows] : rows,
        )
        toast({ title: 'Payslip saved', rec: `${person.n}, ${month}`, text: out.name })
      },
      register: (month: string, list: Payslip[]) => {
        const out = downloadCSV(csvName(registerFileStem(month)), registerRows(list))
        toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} people` })
      },
    }),
    [toast, tenant.name],
  )
}
