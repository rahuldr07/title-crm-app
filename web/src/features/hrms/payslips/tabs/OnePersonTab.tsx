import { useStageName } from '@/domain/company/naming'
import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Field } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { PAYMONTHS } from '@/data/hrms'
import { useRuns } from '@/domain/payroll/payruns'
import type { Person } from '@/data/types'
import { payslipOf } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { usePayslipDownloads } from '@/features/hrms/payslips/usePayslipDownloads'
import { sumPayslips } from '@/features/hrms/payslips/payslips'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

export function OnePersonTab({
  who,
  people,
  onPick,
}: {
  who: Person | undefined
  people: Person[]
  onPick: (id: string) => void
}) {
  const navigate = useGo()
  const stageName = useStageName()
  const { openModal } = useUi()
  const download = usePayslipDownloads()

  const runs = useRuns()
  const months = useMemo(() => PAYMONTHS.filter((m) => runs[m]?.published), [runs])
  const rows = useMemo(
    () => (who ? months.map((m) => ({ m, s: payslipOf(who, m) })) : []),
    [who, months],
  )

  const sum = useMemo(() => sumPayslips(rows.map((r) => r.s)), [rows])
  const latest = rows.at(-1)

  const openPayslip = (mn: string) =>
    who && navigate({ to: '/payslips/$personId', params: { personId: who.id }, search: { m: mn } })

  const showUnpaid = () => {
    if (!who) return
    const withUnpaid = rows.filter((r) => r.s.unpaid > 0)
    openModal({
      title: `${who.n} — months with an unpaid day`,
      body: (
        <>
          {withUnpaid.length ? (
            <List>
              {withUnpaid.map((r) => (
                <ListItem
                  key={r.m}
                  icon={<span className="text-destructive-strong text-base">⚑</span>}
                  title={r.m}
                  detail={`${r.s.unpaid} unpaid of ${r.s.a.working} working days`}
                  right={<span className="font-mono tabular-nums text-destructive-strong">−{inr(r.s.lopAmt)}</span>}
                />
              ))}
            </List>
          ) : (
            <Note size="body" margin={0}>
              No month has an unpaid day — every payslip is a full month.
            </Note>
          )}
          <Note margin="14px 0 0">
            An unpaid day is the commonest reason someone queries a payslip. Having the month named
            makes that a thirty-second conversation.
          </Note>
        </>
      ),
    })
  }

  return (
    <>
      <Field label="Whose payslips" style={{ maxWidth: 340, marginBottom: 16 }}>
        <Combobox
          field
          id="pspSel"
          value={who?.id ?? ''}
          onChange={onPick}
          options={people.map((p) => [p.id, `${p.n} — ${stageName(p.dep[0] ?? '—')}`] as const)}
        />
      </Field>

      {!latest ? (
        <Card padded>
          <Note size="body" margin={0}>
            No month has been published yet, so there is nothing to send.
          </Note>
        </Card>
      ) : (
        <>
          <Kpis style={{ marginBottom: 16 }}>
            <Kpi
              title="Gross so far"
              value={inr(sum.gross)}
              valueSize="var(--text-page)"
              detail={`across ${rows.length} months`}
              icon="›"
              hint="The latest payslip"
              onClick={() => openPayslip(latest.m)}
            />
            <Kpi
              title="Deducted"
              value={inr(sum.ded)}
              valueTone="warn"
              valueSize="var(--text-page)"
              detail={`including ${inr(sum.tds)} tax`}
              icon="›"
              hint="The latest payslip"
              onClick={() => openPayslip(latest.m)}
            />
            <Kpi
              title="Taken home"
              value={inr(sum.net)}
              valueTone="ok"
              valueSize="var(--text-page)"
              detail="as credited"
              icon="›"
              hint="The latest payslip"
              onClick={() => openPayslip(latest.m)}
            />
            <Kpi
              title="Unpaid days"
              value={sum.unpaid}
              valueTone={sum.unpaid ? 'warn' : 'ok'}
              tone={sum.unpaid ? 'warn' : undefined}
              detail="the reason a month looks light"
              icon="›"
              hint="Which months, and why"
              onClick={showUnpaid}
            />
          </Kpis>

          <DataTable
            mobile="cards"
            noun="payslips"
            min={760}
            cols={[
              { l: 'Month', w: 170, f: 0 },
              { l: 'Gross', w: 130, f: 0, num: true },
              { l: 'Deductions', w: 130, f: 0 },
              { l: 'Net', w: 130, f: 0, num: true },
              { l: 'Unpaid', w: 110, f: 0 },
              { l: '', sort: false },
            ]}
            rows={rows.map((r, i) => ({
              id: r.m,
              onClick: () => openPayslip(r.m),
              label: `Open the ${r.m} payslip`,
              c: [
                { v: r.m, sort: i },
                { v: inr(r.s.gross), mono: true, sort: r.s.gross },
                { v: inr(r.s.totalDed), mono: true, tone: 'warn', sort: r.s.totalDed },
                { v: inr(r.s.net), mono: true, tone: 'ok', sort: r.s.net },
                { v: r.s.unpaid || '—', mono: true, tone: r.s.unpaid ? 'warn' : 'gr', sort: r.s.unpaid },
                {
                  raw: (
                    <Btn
                      variant="outline"
                      size="sm"
                      aria-label={`Download the ${r.m} payslip`}
                      onClick={() => {
                        if (who) download.payslip(who, r.m)
                      }}
                    >
                      Download
                    </Btn>
                  ),
                },
              ],
            }))}
            footer={['Total of these months', inr(sum.gross), inr(sum.ded), <span className="text-success-strong">{inr(sum.net)}</span>]}
            emptyText="No month has been published yet, so there is nothing to send. Payslips appear here once a payroll run is published."
          />

          <Note top={10}>
            This is the view for the question people actually ask — <i>send me my last three
            payslips</i>. It used to mean switching month by month and downloading one at a time.
          </Note>
        </>
      )}
    </>
  )
}
