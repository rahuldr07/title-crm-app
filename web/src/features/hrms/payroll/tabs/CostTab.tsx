import { Assumption } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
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
import { bankFile, exportRefusal, STATUTORY_FILES, statutoryFile } from '@/features/hrms/payroll/payrollFiles'
import { blockedBy } from '@/shared/lib/buttonProps'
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
  const withheld = STATUTORY_FILES.flatMap(([label, , header]) => (exportRefusal(me, header) ? [label] : []))
  const getBank = () => {
    const file = bankFile(me, totals.list, month)
    if (!refuse(file.refused) || !file.rows) return
    save('bank-file', file.rows, 'credits', `${file.payable} credit${file.payable === 1 ? '' : 's'}${file.left ? `; ${file.left} left out for bank details that would bounce` : ''}`)
  }
  return (
    <>
      <Inline align={false} gap={8} wrap>
        {bank ? <Btn size="sm" variant="outline" onClick={getBank}>Get the bank file</Btn> : null}
        {STATUTORY_FILES.map((f) => (
          <Btn
            key={f[0]}
            variant="outline"
            size="sm"
            {...blockedBy(exportRefusal(me, f[2]))}
            onClick={() => {
              const out = statutoryFile(me, f, totals.list)
              if (out.rows) save(f[1], out.rows, 'people')
            }}
          >
            {f[0]}
          </Btn>
        ))}
      </Inline>
      <Fault text={fault} />
      {withheld.length ? (
        <Note top={10}>
          {withheld.join(', ')} carry PAN, UAN or ESIC numbers, which are personal records: exporting
          them needs permission to manage staff as well as to see pricing, and your role does not have both.
        </Note>
      ) : null}
    </>
  )
}

export function CostTab({ month, totals }: { month: string; totals: PayTotals }) {
  return (
    <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px]">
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
        <Note top={12}>Net pay lands in accounts; this adds the employer’s contributions.</Note>
      </Card>

      <Card padded>
        <Label>To pay the government</Label>
        <List>
          {(
            [
              ['Provident fund, employee and employer', totals.pf + totals.erpf, 'EPFO, by the 15th'],
              ['ESI, employee and employer', totals.esi + totals.esiEr, 'ESIC, by the 15th'],
              ['Professional tax', totals.pt, `${payCfgOf(month).ptState}, monthly`],
              ['Income tax (TDS)', totals.tds, 'by the 7th of next month'],
            ] as [string, number, string][]
          ).map(([label, v, when]) => (
            <ListItem key={label} title={label} detail={when} right={<span className="font-mono tabular-nums">{inr(v)}</span>} />
          ))}
        </List>
        <div className="mt-3.5">
          <SeedFiles month={month} totals={totals} />
        </div>
        <Assumption title="These are the right figures in the right shape, not portal-ready files">
          Each downloads with the columns the corresponding portal asks for, from the same run the
          register came from. <b>The exact file layouts change, and each portal has its own
          validator</b> — have whoever files your returns run one through before you rely on it.
        </Assumption>
      </Card>
    </div>
  )
}
