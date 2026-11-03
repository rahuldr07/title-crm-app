import { useStageName } from '@/domain/company/naming'
import { BarRow } from '@/shared/ui/Bar'
import { Card } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { ASSIGN_STAGES } from '@/data/org'
import { median } from '@/shared/lib/stats'
import { hh } from '@/domain/assignment/sla'
import type { StageWork } from '@/domain/quality/quality'
import { fmtDate, ratioText } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'

export function QcStaffBudget({ t }: { t: StageWork }) {
  const stageName = useStageName()
  return (
    <>
      <SectionHead>Time against the budget, department by department</SectionHead>
      <Card padded>
        <Note margin="0 0 14px">
          Their own stages only. The budget is whatever Stage budgets allows that department on that
          product, so a 40-year search is judged against a 40-year search budget.
        </Note>
        {ASSIGN_STAGES.map((st) => {
          const list = t.stages[st]
          if (!list?.length) return null
          const m = median(list.map((x) => x.ratio))
          const ov = list.filter((x) => x.over).length
          return (
            <BarRow
              key={st}
              cols="118px 1fr 190px"
              padding="7px 0"
              label={stageName(st)}
              value={m}
              max={2}
              budget={{ value: 1, max: 2 }}
              tone={m > 1 ? 'warn' : undefined}
              right={
                <>
                  {ratioText(m)} budget
                  <span className={ov / list.length > 0.3 ? 'text-warning-strong' : 'text-muted-foreground'}>
                    {' '}
                    · over on {ov} of {list.length}
                  </span>
                </>
              }
            />
          )
        })}
        <Note top={12}>
          The pale bar is the budget, the solid bar is their median.{' '}
          {t.erratic
            ? `Their typical order is fine — a median of ${ratioText(t.ratio)} — but they only land inside budget ${t.onBudget}% of the time against ${t.expected}% for their peers. That is a spread problem, not a speed problem: most orders are quick and a few run long. Worth finding out what the long ones have in common before treating it as pace.`
            : t.ratio > 1.05
              ? `They run at ${ratioText(t.ratio)} the time allowed, and land inside budget ${t.onBudget}% of the time against ${t.expected}% for peers doing the same stages — so this is not explained by the work they happen to get.`
              : t.vsPeers >= 5
                ? `They beat their peers by ${t.vsPeers} points on the same stages. Worth checking the defect count before calling that a good thing — speed bought with skipped checks is not speed.`
                : `They track the budget closely, and sit within ${Math.abs(t.vsPeers)} point${Math.abs(t.vsPeers) === 1 ? '' : 's'} of what peers on the same stages manage.`}
        </Note>
      </Card>

      {t.causedLate ? (
        <>
          <SectionHead>Late deliveries where their stage overran</SectionHead>
          <DataTable
            noun="late deliveries"
            min={800}
            cols={[
              { l: '#', w: 40, f: 0, sort: false },
              { l: 'Delivered', w: 120, f: 0 },
              { l: 'Order', w: 140, f: 0 },
              { l: 'Stage', w: 130, f: 0 },
              { l: 'Took', w: 130, f: 0 },
              { l: 'Against a budget of' },
            ]}
            rows={t.items
              .filter((x) => x.over && x.d.late)
              .slice(0, 10)
              .map((x, i) => ({
                id: `${x.d.id}-${x.st}-${i}`,
                c: [
                  { v: i + 1, mono: true, tone: 'gr' },
                  { v: fmtDate(x.d.d), mono: true, sort: +x.d.d },
                  { v: x.d.id, mono: true, s: `${x.d.cl} · ${x.d.pr}` },
                  { v: stageName(x.st), small: true },
                  { v: hh(x.h), mono: true, tone: 'warn', sort: x.h },
                  {
                    raw: (
                      <div className="font-mono tabular-nums text-13">
                        {hh(x.budget)}{' '}
                        <span className={x.ratio > 2 ? 'text-destructive-strong' : 'text-warning-strong'}>· {ratioText(x.ratio, 1)}</span>
                      </div>
                    ),
                    sort: x.budget,
                  },
                ],
              }))}
            emptyText="None of their stages overran on a late delivery in this range. Pick a longer range above to look further back."
          />
          <Note top={10}>
            An order can be late without this list growing — a stage that stayed inside its budget is not
            the reason the order missed.
          </Note>
        </>
      ) : null}
    </>
  )
}
