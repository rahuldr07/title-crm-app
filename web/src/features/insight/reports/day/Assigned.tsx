import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { SectionHead } from '@/shared/ui/PageHead'
import { assignedCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { board } from '@/domain/assignment/engine'
import { useOrders } from '@/domain/orders/orders'
import { dayAssigns } from './intake'
import { availOn } from '@/domain/leave/leave'
import { now } from '@/shared/lib/clock'
import { ASSIGN_STAGES } from '@/data/org'
import { AVAIL } from '@/data/people'
import { PRODUCTS } from '@/data/catalog'
import { fmtDate, labelOf, parseIso } from '@/shared/lib/format'
import { useStaff } from '@/domain/people/roster'
import { Note } from '@/shared/ui/Layout'

const val = (n: number) => (n ? <b className="font-mono tabular-nums">{n}</b> : <span className="text-muted-foreground">—</span>)

export function Assigned({ day, onOpenStaff }: { day: string; onOpenStaff: () => void }) {
  const everyone = useStaff()
  const stageName = useStageName()
  const { run } = board()
  const orders = useOrders()
  const navigate = useGo()
  const [dept, setDept] = useState('all')

  const as = dayAssigns(orders, day)
  const at = day === 'all' ? now() : parseIso(day)
  useReportExport(() => assignedCsv(as))
  const scope = day === 'all' ? `all ${run.days.length} days` : fmtDate(parseIso(day))
  const products = PRODUCTS.map((p) => p.id).filter((id) => as.some((a) => a.o.pr === id))
  const shown = ASSIGN_STAGES.filter((d) => dept === 'all' || d === dept)
  const peopleIn = (d: string) =>
    everyone.filter((s) => s.dep.includes(d)).sort((a, b) => a.n.localeCompare(b.n))

  return (
    <>
      <Banner
        tone="info"
        title={`${as.length} assignments across ${ASSIGN_STAGES.length} departments, ${scope}`}
        action={
          <Btn variant="outline" onClick={onOpenStaff}>
            Per-person detail
          </Btn>
        }
      >
        Every order passes through each department, so one order appears once per row of stages. A person
        listed with no orders was eligible but not needed.
      </Banner>

      <div className="mt-4 mb-1 flex">
        <Select
          label="Filter by department"
          style={{ minWidth: 250, width: 'auto' }}
          value={dept}
          onChange={setDept}
          options={[
            ['all', 'All departments'] as const,
            ...ASSIGN_STAGES.map((d) => [d, `${stageName(d)} (${as.filter((a) => a.stage === d).length})`] as const),
          ]}
        />
      </div>

      {shown.map((d) => {
        const mine = as.filter((a) => a.stage === d)
        const ppl = peopleIn(d)
        return (
          <div key={d}>
            <SectionHead>
              {stageName(d)}: {mine.length} assigned
            </SectionHead>
            <Card>
              <MatrixTable
                label={`${stageName(d)} assignments by person and product`}
                min={296 + products.length * 68}
                style={{ tableLayout: 'fixed' }}
              >
                <colgroup>
                  <col style={{ width: '16rem' }} />
                  {products.map((p) => (
                    <col key={p} />
                  ))}
                  <col style={{ width: '5rem' }} />
                </colgroup>
                <thead>
                  <tr>
                    <Th>{stageName(d)}</Th>
                    {products.map((p) => (
                      <Th key={p} num title={PRODUCTS.find((x) => x.id === p)?.n ?? p}>
                        {p}
                      </Th>
                    ))}
                    <Th num>Total</Th>
                  </tr>
                </thead>
                <tbody>
                  {ppl.map((s) => {
                    const his = mine.filter((a) => a.who === s.id)
                    return (
                      <tr key={s.id}>
                        <td>
                          <Press
                            className="font-[650]"
                            style={{ color: 'var(--primary)' }}
                            onClick={() => navigate({ to: '/staff/$personId', params: { personId: s.id } })}
                          >
                            {s.n}
                          </Press>
                          {availOn(s, at) !== 'ok' ? (
                            <>
                              {' '}
                              <Chip kind="r">{labelOf(AVAIL, availOn(s, at))[0]}</Chip>
                            </>
                          ) : null}
                        </td>
                        {products.map((p) => (
                          <td className="tf-cell-num" key={p} title={`${s.n} · ${p}`}>
                            {val(his.filter((a) => a.o.pr === p).length)}
                          </td>
                        ))}
                        <td className="tf-cell-num font-bold bg-muted">{his.length || '—'}</td>
                      </tr>
                    )
                  })}
                  <tr>
                    <td className="font-bold">All of {stageName(d)}</td>
                    {products.map((p) => (
                      <td className="tf-cell-num font-bold bg-muted" key={p}>
                        {mine.filter((a) => a.o.pr === p).length || '—'}
                      </td>
                    ))}
                    <td className="tf-cell-num font-bold bg-muted">{mine.length}</td>
                  </tr>
                </tbody>
              </MatrixTable>
            </Card>
          </div>
        )
      })}

      <Note top={10}>
        Counts come from the assignment engine, not from a separate tally, so this and the Assignment screen
        can never disagree.
      </Note>
    </>
  )
}
