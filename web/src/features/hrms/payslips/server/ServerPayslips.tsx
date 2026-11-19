import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useSession } from '@/domain/auth/SessionProvider'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Combobox } from '@/shared/ui/Combobox'
import { DataTable } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { Field } from '@/shared/ui/Form'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Inline, Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName, newestFirst, num, rupees, runStatus } from '@/domain/payroll/payroll.map'
import { loadPayslip, useRunDetails } from '@/domain/payroll/usePayrollServer'
import type { WireRun, WireSlipSummary } from '@/domain/payroll/payroll.api'
import { fmtDate } from '@/shared/lib/format'
import { dayDate, istDay } from '@/shared/lib/ist'
import { savePayslip } from '@/shared/hooks/payslipFile'
import { FilterBar } from '@/shared/ui/FilterBar'

const TABS = ['This month', 'One person'] as const
type Tab = (typeof TABS)[number]

function Download({ run, who, name, refuse }: { run: WireRun; who: WireSlipSummary; name: string; refuse: (refused: string | null) => boolean }) {
  const { tenant } = useSession()
  const { toast } = useUi()
  return (
    <Btn
      variant="outline"
      size="sm"
      aria-label={`Download ${who.name}’s ${name} payslip`}
      onClick={() => void savePayslip(toast, refuse, () => loadPayslip(run.id, who.staff_member_id), tenant.name, `${who.name}, ${name}`)}
    >
      Download
    </Btn>
  )
}

function ThisMonth({ published, month, setMonth }: { published: WireRun[]; month: string; setMonth: (m: string) => void }) {
  const go = useGo()
  const { openModal, closeModal } = useUi()
  const [only, setOnly] = useState<'all' | 'lop'>('all')
  const [query, setQuery] = useState('')
  const [fault, refuse] = useRefusal()
  const run = published.find((r) => r.month === month)
  const [detail] = useRunDetails(run ? [run.id] : [])
  const d = detail?.data

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (d?.people ?? []).filter((p) => (only === 'lop' ? num(p.lop_days) > 0 : true) && (!q || p.name.toLowerCase().includes(q) || p.departments.join(' ').toLowerCase().includes(q)))
  }, [d, only, query])
  const withLop = (d?.people ?? []).filter((p) => num(p.lop_days) > 0)
  const open = (id: string) => go({ to: '/payslips/$personId', params: { personId: id }, search: { m: month } })

  const credited = () =>
    d &&
    openModal({
      title: `What was credited — ${monthName(month)}`,
      body: (
        <>
          <Inline align={false} justify="space-between" className="py-2 px-0.5">
            <span>Gross earnings</span>
            <span className="font-mono tabular-nums">{rupees(d.totals.gross)}</span>
          </Inline>
          <Inline align={false} justify="space-between" className="py-2 px-0.5">
            <span>Less deductions</span>
            <span className="font-mono tabular-nums text-danger-text">−{rupees(d.totals.deductions)}</span>
          </Inline>
          <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0.5 text-base border-t border-t-border mt-2.5">
            <b>Credited to {d.totals.people} accounts</b>
            <b className="font-mono tabular-nums text-success-text">{rupees(d.totals.net)}</b>
          </Inline>
          <Note margin="14px 0 0">The figures the run was approved on. A payslip is not recomputed when it is opened.</Note>
        </>
      ),
      footer: <Btn onClick={closeModal}>Close</Btn>,
    })

  return (
    <>
      <FilterBar label="Month" facets={<>
        {published.map((r) => (
          <Pill key={r.id} on={month === r.month} onClick={() => setMonth(r.month)}>
            {monthName(r.month)} <Chip kind="v">Published</Chip>
          </Pill>
        ))}
      </>} />
      {!run ? (
        <Card padded>
          <Note margin={0}>No payslips are out yet. They are produced when a run is published, and showing a draft to anyone would be worse than showing nothing.</Note>
          <div className="mt-3.5">
            <Btn onClick={() => go({ to: '/payroll' })}>Open the run</Btn>
          </div>
        </Card>
      ) : !d ? (
        <Note top={12}>Loading {monthName(month)} from the server.</Note>
      ) : (
        <>
          <Kpis>
            <Kpi title="Payslips out" value={d.totals.people} detail="visible to each person" />
            <Kpi title="Total net" value={rupees(d.totals.net)} valueTone="ok" valueSize="var(--text-page)" detail="as credited" icon="›" hint="Gross less deductions" onClick={credited} />
            <Kpi title="With a deduction for unpaid days" value={withLop.length} valueTone={withLop.length ? 'warn' : 'ok'} tone={withLop.length ? 'warn' : undefined} detail="the ones people query" icon="›" hint="Filter the list to just these" onClick={() => setOnly('lop')} />
            <Kpi title="Published" value={run.published_at ? fmtDate(dayDate(istDay(new Date(run.published_at)))) : '—'} valueSize="var(--text-page)" detail="open the run" icon="›" onClick={() => go({ to: '/payroll' })} />
          </Kpis>
          <FilterBar label="Which payslips" search={{ label: 'Find a person or department', value: query, onChange: setQuery }} facets={<>
            <Pill on={only === 'all'} onClick={() => setOnly('all')}>
              Everyone
            </Pill>
            <Pill on={only === 'lop'} onClick={() => setOnly('lop')}>
              With a deduction — {withLop.length}
            </Pill>
          </>} />
          <Fault text={fault} />
          <DataTable
            mobile="cards"
            noun="payslips"
            min={860}
            cols={[{ l: 'Name', w: 200, f: 0 }, { l: 'Department', w: 140, f: 0 }, { l: 'Gross', w: 130, f: 0, num: true }, { l: 'Deductions', w: 130, f: 0, num: true }, { l: 'Net', w: 130, f: 0, num: true }, { l: '', sort: false }]}
            rows={rows.map((x) => ({
              id: x.staff_member_id,
              onClick: () => open(x.staff_member_id),
              label: `Open ${x.name}’s payslip for ${monthName(month)}`,
              c: [
                {
                  raw: (
                    <Inline gap={8}>
                      <Avatar name={x.name} />
                      <b>{x.name}</b>
                    </Inline>
                  ),
                  sort: x.name,
                },
                { v: x.departments[0] ?? '—', tone: 'gr', small: true },
                { v: rupees(x.gross), mono: true, sort: num(x.gross), s: num(x.lop_days) ? `${num(x.lop_days)} unpaid` : null },
                { v: rupees(x.deductions), mono: true, tone: 'warn', sort: num(x.deductions) },
                { v: rupees(x.net), mono: true, tone: 'ok', sort: num(x.net) },
                { raw: <Download run={run} who={x} name={monthName(month)} refuse={refuse} /> },
              ],
            }))}
            emptyText={only === 'lop' && !query.trim() ? `Nobody lost pay for unpaid days in ${monthName(month)}. Choose Everyone to see every payslip.` : 'Nobody matches that. Check the spelling, or choose Everyone and clear the search.'}
          />
          <Note top={10}>Each person sees only their own, under My payslips. This list exists so whoever runs payroll can answer a question without asking them to forward it.</Note>
        </>
      )}
    </>
  )
}

function OnePerson({ published, people, who, onPick }: { published: WireRun[]; people: { id: string; name: string }[]; who: string; onPick: (id: string) => void }) {
  const go = useGo()
  const [fault, refuse] = useRefusal()
  const details = useRunDetails(published.map((r) => r.id))
  const rows = published.flatMap((r, i) => {
    const mine = details[i]?.data?.people.find((p) => p.staff_member_id === who)
    return mine ? [{ run: r, slip: mine }] : []
  })
  const sum = rows.reduce((a, r) => ({ gross: a.gross + num(r.slip.gross), ded: a.ded + num(r.slip.deductions), net: a.net + num(r.slip.net), tds: a.tds + num(r.slip.tds), lop: a.lop + num(r.slip.lop_days) }), { gross: 0, ded: 0, net: 0, tds: 0, lop: 0 })
  const open = (month: string) => go({ to: '/payslips/$personId', params: { personId: who }, search: { m: month } })
  const latest = rows[0]
  return (
    <>
      <Field label="Whose payslips" style={{ maxWidth: 340, marginBottom: 16 }}>
        <Combobox field id="pspSel" value={who} onChange={onPick} options={people.map((p) => [p.id, p.name] as const)} />
      </Field>
      {!latest ? (
        <Card padded>
          <Note size="body" margin={0}>No month has been published for this person yet, so there is nothing to send.</Note>
        </Card>
      ) : (
        <>
          <Kpis>
            <Kpi title="Gross so far" value={rupees(String(sum.gross))} valueSize="var(--text-page)" detail={`across ${rows.length} months`} icon="›" hint="The latest payslip" onClick={() => open(latest.run.month)} />
            <Kpi title="Deducted" value={rupees(String(sum.ded))} valueTone="warn" valueSize="var(--text-page)" detail={`including ${rupees(String(sum.tds))} tax`} icon="›" hint="The latest payslip" onClick={() => open(latest.run.month)} />
            <Kpi title="Taken home" value={rupees(String(sum.net))} valueTone="ok" valueSize="var(--text-page)" detail="as credited" icon="›" hint="The latest payslip" onClick={() => open(latest.run.month)} />
            <Kpi title="Unpaid days" value={sum.lop} valueTone={sum.lop ? 'warn' : 'ok'} tone={sum.lop ? 'warn' : undefined} detail="the reason a month looks light" />
          </Kpis>
          <Fault text={fault} />
          <DataTable
            mobile="cards"
            noun="payslips"
            min={760}
            cols={[{ l: 'Month', w: 170, f: 0 }, { l: 'Gross', w: 130, f: 0, num: true }, { l: 'Deductions', w: 130, f: 0, num: true }, { l: 'Net', w: 130, f: 0, num: true }, { l: 'Unpaid', w: 110, f: 0, num: true }, { l: '', sort: false }]}
            rows={rows.map((r) => ({
              id: r.run.month,
              onClick: () => open(r.run.month),
              label: `Open the ${monthName(r.run.month)} payslip`,
              c: [
                { v: monthName(r.run.month), sort: r.run.month },
                { v: rupees(r.slip.gross), mono: true, sort: num(r.slip.gross) },
                { v: rupees(r.slip.deductions), mono: true, tone: 'warn', sort: num(r.slip.deductions) },
                { v: rupees(r.slip.net), mono: true, tone: 'ok', sort: num(r.slip.net) },
                { v: num(r.slip.lop_days) || '—', mono: true, tone: num(r.slip.lop_days) ? 'warn' : 'gr', sort: num(r.slip.lop_days) },
                { raw: <Download run={r.run} who={r.slip} name={monthName(r.run.month)} refuse={refuse} /> },
              ],
            }))}
            footer={['Total of these months', rupees(String(sum.gross)), rupees(String(sum.ded)), <span className="text-success-text">{rupees(String(sum.net))}</span>]}
            emptyText="No month has been published yet, so there is nothing to send."
          />
        </>
      )}
    </>
  )
}

export function ServerPayslips() {
  const go = useGo()
  const book = usePayrollBook()
  const search = useSearch({ from: '/payroll' })
  const published = newestFirst(book.runs).filter((r) => r.status === 'published')
  const latest = published[0]
  const tab: Tab = TABS.includes(search.tab as Tab) ? (search.tab as Tab) : 'This month'
  const month = search.m && published.some((r) => r.month === search.m) ? search.m : (latest?.month ?? '')
  const [first] = useRunDetails(latest ? [latest.id] : [])
  const people = (first?.data?.people ?? []).map((p) => ({ id: p.staff_member_id, name: p.name }))
  const who = search.p && people.some((p) => p.id === search.p) ? search.p : (people[0]?.id ?? '')

  const setView = (next: { tab?: Tab; m?: string; p?: string }) => go({ to: '/payroll', search: (prev: Record<string, unknown>) => ({ ...prev, ...next }), replace: true })

  if (book.unread.includes('runs')) {
    return (
      <>
        <PageHead band title="Payslips" />
        <Banner tone="danger" title="Pay runs could not be read from the server">
          Reload to try again.
        </Banner>
      </>
    )
  }

  const [label] = latest ? runStatus(latest.status) : ['Nothing published']
  return (
    <>
      <PageHead
        band
        title="Payslips"
        sub={tab === 'One person' ? `${people.find((p) => p.id === who)?.name ?? 'Nobody'} · ${published.length} published payslip${published.length === 1 ? '' : 's'}` : latest ? `${monthName(month)} · ${label.toLowerCase()}` : 'Nothing has been published yet'}
        actions={
          <Btn variant="outline" onClick={() => go({ to: '/payroll' })}>
            The run
          </Btn>
        }
        tabs={<Tabs id="payslips" tabs={[...TABS]} value={tab} onChange={(t) => setView({ tab: t })} />}
      />
      <TabPanel id="payslips" index={TABS.indexOf(tab)}>
        {tab === 'This month' ? <ThisMonth published={published} month={month} setMonth={(m) => setView({ m })} /> : <OnePerson published={published} people={people} who={who} onPick={(p) => setView({ p })} />}
      </TabPanel>
    </>
  )
}
