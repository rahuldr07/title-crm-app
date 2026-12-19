import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { now } from '@/shared/lib/clock'
import { fmtDate } from '@/shared/lib/format'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Btn } from '@/shared/ui/Button'
import { inBar } from '@/shared/ui/style'
import { Select, Textarea } from '@/shared/ui/Controls'
import { DataTable } from '@/shared/ui/DataTable'
import { Field } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { useUi } from '@/shared/ui/UiProvider'
import { evidenceOf, isClosed, monthText, keysOf, labelOf, measuresOf, noData, scoreOf } from '@/domain/performance/perfModel'
import { Facts, Fold } from './PerfParts'
import { saveHike, useHikes, type Hike, type Member, type Perf } from './usePerf'

const DECISIONS = [['increase', 'Propose increase'], ['no-increase', 'No increase'], ['defer', 'Defer review']] as const

type Draft = { decision: Hike['decision'] | ''; increase: string; notes: string }

function HikeForm({ m, year, closed }: { m: Member; year: string; closed: boolean }) {
  const { me } = useSession()
  const { toast } = useUi()
  const key = `${m.id}:${year}`
  const saved = useHikes()[key]
  const [edit, setEdit] = useState<{ key: string; d: Draft } | null>(null)
  const d: Draft = edit?.key === key ? edit.d : { decision: saved?.decision ?? '', increase: saved?.increase ? String(saved.increase) : '', notes: saved?.notes ?? '' }
  const change = (next: Partial<Draft>) => setEdit({ key, d: { ...d, ...next } })
  const amount = Number(d.increase)
  const problem = !d.decision ? 'Pick a decision.' : !d.notes.trim() ? 'Enter review notes.' : d.decision === 'increase' && !(amount >= 0.01) ? 'Enter a positive increase.' : null
  const save = () => {
    if (!d.decision || problem) return
    const out = saveHike(me, key, { decision: d.decision, increase: d.decision === 'increase' ? amount : d.decision === 'no-increase' ? 0 : null, notes: d.notes.trim(), by: me.n, on: fmtDate(now()) })
    if (out) {
      toast({ tone: 'err', title: 'Not saved', text: out })
      return
    }
    setEdit(null)
    toast({ title: 'Review draft saved', text: `${m.n} · ${year}` })
  }
  return (
    <div className="mt-3 grid gap-2.5 rounded-ctl border border-(--wm-line2) bg-(--wm-soft) p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-13 font-semibold">Yearly hike review</h4>
          <p className="text-xs text-ink2">{closed ? 'Record the Admin or HR decision for this review year.' : 'The year is still open. Record a draft for year-end review.'}</p>
        </div>
        {edit?.key === key ? <span className="rounded-xs bg-(--wm-tile) px-2 py-1 text-xs text-(--wm-tile-ink)">Unsaved changes</span> : saved ? <span className="rounded-xs bg-(--wm-tile) px-2 py-1 text-xs text-(--wm-tile-ink)">Draft saved</span> : null}
      </div>
      <div className="grid gap-2 @min-[32rem]:grid-cols-2">
        <Field label="Decision">
          <Select label="Decision" options={[['', 'Select decision'] as const, ...DECISIONS]} value={d.decision} onChange={(decision) => change({ decision })} />
        </Field>
        <Field label="Proposed increase (%)">
          <Input label="Proposed increase (%)" type="number" inputMode="decimal" min="0.01" step="0.01" value={d.decision === 'increase' ? d.increase : ''} disabled={d.decision !== 'increase'} onChange={(e) => change({ increase: e.target.value })} />
        </Field>
      </div>
      <Field label="Review notes">
        <Textarea label="Review notes" rows={3} maxLength={1500} value={d.notes} onChange={(e) => change({ notes: e.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Btn variant="primary" size="sm" {...blockedBy(problem)} onClick={save}>Save review draft</Btn>
        {saved ? <span className="text-xs text-ink2">Last saved by {saved.by} · {saved.on}</span> : null}
      </div>
      <p className="text-xs text-ink2">Draft stored in this browser. Payroll changes require your approval process.</p>
    </div>
  )
}

export function AnnualReview({ perf, m, year, setYear, hikes }: { perf: Perf; m: Member; year: string; setYear: (y: string) => void; hikes: boolean }) {
  const annual = perf.record(m, 'yearly', year)
  const score = scoreOf(annual, 'yearly')
  const values = measuresOf(annual)
  const closed = isClosed(year, perf.today)
  const keys = keysOf(annual)
  return (
    <Fold title={`Annual review${hikes ? ' and hike decision' : ''}`}>
      <section aria-label="Annual performance review">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Annual performance review</h3>
            <p className="text-xs text-ink2">{`${closed ? 'Closed year' : 'Year to date · closed workdays'} · ${annual.days} worked days`}</p>
          </div>
          <Select label="Year" className={inBar} options={perf.years.map((y) => [y, y] as const)} value={year} onChange={setYear} />
        </div>
        <Facts
          items={[
            ['Overall score', score === null ? 'Pending' : `${score.toFixed(1)} / 100`],
            ['Work completed', `${annual.completed} / ${annual.assigned}`, `${annual.excused} external blockers excluded from scoring`],
            ...keys.map((k) => [labelOf(annual.stage, k, perf.nm), noData(k, values[k]), evidenceOf(k, annual)] as [string, string, string]),
          ]}
        />
        <Fold title="Month-by-month results">
          <DataTable
            noun="months"
            paged={false}
            serial={false}
            frame={false}
            features={{ menu: false, resize: false, keys: false }}
            emptyText="No months with work in this year."
            cols={[{ l: 'Month' }, { l: 'Completed / assigned', num: true }, ...keys.map((k) => ({ l: labelOf(annual.stage, k, perf.nm), num: true })), { l: 'Score / 100', num: true }]}
            rows={perf.months.filter((mo) => mo.startsWith(year)).map((mo) => {
              const r = perf.record(m, 'monthly', mo)
              const v = measuresOf(r)
              const s = scoreOf(r, 'monthly')
              return { id: mo, c: [{ v: monthText(mo), sort: mo }, { v: `${r.completed} / ${r.assigned}` }, ...keys.map((k) => ({ v: noData(k, v[k]) })), { v: s === null ? 'Pending' : s.toFixed(1) }] }
            })}
          />
        </Fold>
        {hikes ? <HikeForm m={m} year={year} closed={closed} /> : null}
      </section>
    </Fold>
  )
}
