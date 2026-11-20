import { Btn } from '@/shared/ui/Button'
import { now } from '@/shared/lib/clock'
import { dueLine } from '@/features/hrms/payroll/runChecklist'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { DetailRow } from '@/shared/ui/DetailList'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useUi } from '@/shared/ui/UiProvider'
import { companyCost, type PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { payCfgOf } from '@/domain/payroll/payruns'
import { csvName, downloadCSV, type CsvRow } from '@/shared/lib/csv'
import { BANK_HEADER, bankFile, exportRefusal, STATUTORY_FILES, statutoryFile } from '@/features/hrms/payroll/payrollFiles'
import { FileRow, type FileChoice } from '@/features/hrms/payroll/PayrollSteps'
import { useSession } from '@/domain/auth/SessionProvider'
import { Inline, Note } from '@/shared/ui/Layout'

export function useSaveCsv(month: string) {
  const { toast } = useUi()
  return (name: string, rows: CsvRow[], noun: string, text?: string) => {
    const out = downloadCSV(csvName(`${name}-${month.replace(' ', '-')}`), rows)
    toast({ title: 'File saved', rec: out.name, text: text ?? `${out.rows.length - 1} ${noun}` })
  }
}

export function SeedFiles({ month, totals, bank }: { month: string; totals: PayTotals; bank?: boolean }) {
  const { me } = useSession()
  const save = useSaveCsv(month)
  const [fault, refuse] = useRefusal()
  const getBank = () => {
    const file = bankFile(me, totals.list, month)
    if (!refuse(file.refused) || !file.rows) return
    save('bank-file', file.rows, 'credits', `${file.payable} credit${file.payable === 1 ? '' : 's'}${file.left ? `; ${file.left} left out for bank details that would bounce` : ''}`)
  }
  const files: FileChoice[] = [
    ...(bank ? [{ label: 'Get the bank file', blocked: !!exportRefusal(me, BANK_HEADER), onPress: getBank }] : []),
    ...STATUTORY_FILES.map((f) => ({
      label: f[0],
      blocked: !!exportRefusal(me, f[2]),
      onPress: () => {
        const out = statutoryFile(me, f, totals.list)
        if (out.rows) save(f[1], out.rows, 'people')
      },
    })),
  ]
  const withheld = files.filter((f) => f.blocked).map((f) => (f.label === 'Get the bank file' ? 'The bank file' : f.label))
  return (
    <>
      <FileRow
        files={files}
        why={withheld.length ? `${withheld.join(', ')} carry PAN, UAN, ESIC or bank numbers, which are personal records: drawing them needs permission to manage staff as well as to see pricing, and your role does not have both.` : null}
      />
      <Fault text={fault} />
    </>
  )
}

const LINE_TONE = { bad: 'text-danger-text', warn: 'text-warning-text' } as const

export function CostTab({ month, totals }: { month: string; totals: PayTotals }) {
  const { me } = useSession()
  const save = useSaveCsv(month)
  return (
    <div className="grid items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,1fr)_320px]">
      <Card padded>
        <Label>What {month} costs the company</Label>
        {(
          [
            ['Gross earnings', totals.gross],
            ['Provident fund, employer', totals.erpf],
            ['ESI, employer', totals.esiEr],
            ['Gratuity set aside', totals.grat],
          ] as [string, number][]
        ).map(([label, v]) => (
          <DetailRow key={label} label={label} value={<b className="font-mono tabular-nums">{inr(v)}</b>} />
        ))}
        <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0 text-base">
          <b>Cost in all</b>
          <b className="font-mono tabular-nums">{inr(companyCost(totals))}</b>
        </Inline>
        <Note top={12}>Paid to account is what lands in accounts; this adds the employer’s contributions.</Note>
      </Card>

      <Card padded>
        <Label>To pay the government</Label>
        <List>
          {(
            [
              ['PF', totals.pf + totals.erpf, 'EPFO', 15, 'PF ECR'],
              ['ESI', totals.esi + totals.esiEr, 'ESIC', 15, 'ESI return'],
              ['Professional tax', totals.pt, payCfgOf(month).ptState, null, 'PT challan'],
              ['Income tax (TDS)', totals.tds, 'Income tax', 7, 'Form 24Q'],
            ] as [string, number, string, number | null, string][]
          )
            .filter(([, v]) => v)
            .map(([label, v, to, day, fileName]) => {
              const line = day ? dueLine(month, day, now()) : null
              const file = STATUTORY_FILES.find((f) => f[0] === fileName)
              const why = file ? exportRefusal(me, file[2]) : 'No file for this one.'
              return (
                <ListItem
                  key={label}
                  wrap
                  title={
                    <>
                      {label} <span className="font-mono tabular-nums">{inr(v)}</span>
                    </>
                  }
                  detail={<span className={line?.tone ? LINE_TONE[line.tone] : undefined}>{line ? `${to} · ${line.text}` : `${to} · monthly`}</span>}
                  right={
                    file ? (
                      <Btn
                        variant="outline"
                        size="sm"
                        {...(why ? { 'aria-disabled': true, title: why } : {})}
                        onClick={
                          why
                            ? undefined
                            : () => {
                                const out = statutoryFile(me, file, totals.list)
                                if (out.rows) save(file[1], out.rows, 'people')
                              }
                        }
                      >
                        Download {fileName}
                      </Btn>
                    ) : undefined
                  }
                />
              )
            })}
        </List>
      </Card>
      <Note margin={0} className="min-[1081px]:col-start-2">
        Each file has the columns its portal asks for, from the same run as the register. Portals change their layouts, so have whoever files your returns check one first.
      </Note>
    </div>
  )
}
