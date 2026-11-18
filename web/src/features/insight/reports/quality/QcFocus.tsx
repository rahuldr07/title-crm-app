import { useStageName } from '@/domain/company/naming'
import { BarRow } from '@/shared/ui/Bar'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { SectionHead } from '@/shared/ui/PageHead'
import { QC_SCALE, type StageWork } from '@/domain/quality/quality'
import { scoreWord } from '@/domain/quality/quality.map'
import { useWorkflow } from '@/domain/company/workflow'
import { hh } from '@/domain/assignment/sla'
import type { QcEntry } from '@/data/quality'
import { DataTable } from '@/shared/ui/DataTable'
import { ShowAll } from '@/shared/ui/ShowAll'
import { useCappedList } from '@/shared/hooks/useCappedList'
import { fmtDate, ratioText } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

const chipOf = (v: number) => QC_SCALE.find((q) => q[0] === v)?.[2] ?? 'n'

export function QcDefects({ defects }: { defects: QcEntry[] }) {
  const stageName = useStageName()
  const { scale } = useWorkflow()
  const list = [...defects].sort((a, b) => b.d.getTime() - a.d.getTime())
  const shown = useCappedList(list, { keyOf: (x) => `${x.order}-${x.stage}-${x.d.getTime()}` })

  const byScore = [1, 2, 3, 4, 5].map((v) => [v, list.filter((x) => x.score === v).length] as const).filter(([, n]) => n)

  return (
    <>
      <SectionHead>
        What the {list.length} defect{list.length === 1 ? ' was' : 's were'}
      </SectionHead>

      {byScore.length ? (
        <Card padded bottom={14}>
          <Label>By score</Label>
          <Inline align={false} gap={9} wrap className="mt-2">
            {byScore.map(([v, n]) => (
              <Chip key={v} kind={chipOf(v)}>
                {v} {scoreWord(v, scale)} · {n}
              </Chip>
            ))}
          </Inline>
        </Card>
      ) : null}

      <Card>
        <div>
          {shown.shown.map((x, i) => {
            const severe = x.score <= 2
            return (
              <div key={`${x.order}-${x.stage}-${i}`} className="grid grid-cols-[1fr] items-center gap-3 border-t border-border p-4">
                <div className="block min-w-0">
                  <Inline align="flex-start" gap={12} wrap>
                    <span className={cx(severe ? 'text-destructive-strong' : 'text-warning-strong', 'text-lg leading-[1.2]')}>
                      ⚑
                    </span>
                    <div className="flex-1 min-w-65">
                      <div className="text-sm font-[650] mb-1">
                        {x.note || 'No reason was recorded'}
                      </div>
                      <div className="text-13">
                        <b className={severe ? 'text-destructive-strong' : 'text-warning-strong'}>
                          Scored {x.score} — {scoreWord(x.score, scale)}
                        </b>
                      </div>
                    </div>
                    <div className="text-right min-w-52.5">
                      <div className="font-mono tabular-nums text-13">
                        {x.order}
                      </div>
                      <div className="text-muted-foreground text-13">
                        {x.cl} · {x.pr} · {stageName(x.stage)}
                      </div>
                      <div className="text-muted-foreground text-13">
                        {fmtDate(x.d)} · rated by {x.byName}
                      </div>
                    </div>
                  </Inline>
                </div>
              </div>
            )
          })}
        </div>
      </Card>
      <ShowAll list={shown} noun="defects" />

      <Note top={10}>
        A defect is a score of 3 or below. The bold line is what the rater wrote — that, not the
        number, is the thing worth acting on.
      </Note>
    </>
  )
}

export function QcOverBudget({ work, lateOnly }: { work: StageWork; lateOnly: boolean }) {
  const stageName = useStageName()
  const items = work.items
    .filter((x) => x.over && (!lateOnly || x.d.late))
    .sort((a, b) => b.ratio - a.ratio)
  const onTime = items.filter((x) => !x.d.late).length

  return (
    <>
      <SectionHead>
        {lateOnly
          ? `The ${items.length} late deliver${items.length === 1 ? 'y' : 'ies'} their stage overran on`
          : `The ${items.length} stage${items.length === 1 ? '' : 's'} that went over budget`}
      </SectionHead>

      <DataTable
        noun="overruns"
        min={860}
        cols={[
          { l: 'Delivered', w: 120, f: 0 },
          { l: 'Order', w: 165, f: 0 },
          { l: 'Stage', w: 130, f: 0 },
          { l: 'Took', w: 105, f: 0 },
          { l: 'Budget', w: 105, f: 0 },
          { l: 'How far over' },
        ]}
        rows={items.map((x, i) => ({
          id: `${x.d.id}-${x.st}-${i}`,
          c: [
            { v: fmtDate(x.d.d), small: true, sort: +x.d.d },
            {
              raw: (
                <>
                  <div className="font-mono tabular-nums text-13">{x.d.id}</div>
                  <div className="tf-cell-sub">
                    {x.d.cl} · {x.d.pr} · {x.d.slaH}h promise
                  </div>
                  {x.d.late ? <div className="tf-cell-sub text-destructive-strong">delivered late</div> : <div className="tf-cell-sub text-success-strong">still delivered on time</div>}
                </>
              ),
              sort: x.d.id,
            },
            { v: stageName(x.st), small: true },
            { v: hh(x.h), mono: true, tone: 'warn', sort: x.h },
            { v: hh(x.budget), mono: true, tone: 'gr', sort: x.budget },
            { v: `${ratioText(x.ratio)} · +${hh(x.h - x.budget)}`, mono: true, tone: x.ratio > 2 ? 'bad' : 'warn', sort: x.ratio },
          ],
        }))}
        emptyText={
          lateOnly
            ? 'None of their stages overran on a late delivery in this range. Pick a longer range above to look further back.'
            : 'Every stage they worked in this range finished inside its budget. Pick a longer range above to look further back.'
        }
      />

      <Note top={10}>
        Worst first.{' '}
        {lateOnly
          ? 'These are the ones nothing absorbed.'
          : `${onTime} of these still went out on time — the buffer and the other departments absorbed them. That is why this list is longer than the one beside it.`}
      </Note>
    </>
  )
}

const SPREAD = {
  person: { cols: '118px 1fr 62px', gap: 11, pad: '5px 0' },
  team: { cols: '150px 1fr 120px', gap: 12, pad: '6px 0' },
} as const

export function MarkSpread({ marks, mode }: { marks: number[]; mode: keyof typeof SPREAD }) {
  const { cols, gap, pad } = SPREAD[mode]
  const { scale } = useWorkflow()

  return (
    <>
      {[5, 4, 3, 2, 1].map((v) => {
        const n = marks.filter((m) => m === v).length
        return (
          <BarRow
            key={v}
            cols={cols}
            gap={gap}
            padding={pad}
            labelClass=""
            label={
              <Chip kind={chipOf(v)}>
                {v} · {scoreWord(v, scale)}
              </Chip>
            }
            value={n}
            max={marks.length}
            tone={v >= 4 ? 'ok' : 'warn'}
            rightClass="font-mono tabular-nums"
            right={
              mode === 'team'
                ? `${n.toLocaleString()} · ${marks.length ? ((n / marks.length) * 100).toFixed(1) : '0.0'}%`
                : n || '—'
            }
          />
        )
      })}
    </>
  )
}

export function QcMarks({ ratings }: { ratings: QcEntry[] }) {
  return (
    <Card padded>
      <Label>Spread of scores</Label>
      <Note margin="6px 0 12px">
        {ratings.length} rating{ratings.length === 1 ? '' : 's'}, one score each.
      </Note>
      <MarkSpread marks={ratings.map((x) => x.score)} mode="person" />
    </Card>
  )
}
