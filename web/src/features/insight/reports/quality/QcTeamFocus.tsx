import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { BarGrid, BarRow } from '@/shared/ui/Bar'
import { Card, Label } from '@/shared/ui/Card'
import { Press } from '@/shared/ui/Button'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { FocusHead } from '@/features/insight/reports/FocusKpis'
import { RatingMarks } from '@/shared/ui/RatingsTable'
import { MarkSpread } from './QcFocus'
import { hh } from '@/domain/assignment/sla'
import { fmtDate } from '@/shared/lib/format'
import { averageText, reasonCounts, type RatedPerson } from '@/domain/quality/quality'
import type { Delivery } from '@/data/deliveries'
import type { QcEntry } from '@/data/quality'
import type { Range } from '@/shared/lib/range'
import { Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

export function QcTeamFocus({
  focus,
  dels,
  rows,
  defects,
  range,
  people,
  overall,
  onBack,
  onOpenPerson,
  onOpenRules,
}: {
  focus: string
  dels: Delivery[]
  rows: QcEntry[]
  defects: QcEntry[]
  range: Range
  people: RatedPerson[]
  overall: number | null
  onBack: () => void
  onOpenPerson: (name: string) => void
  onOpenRules: () => void
}) {
  const stageName = useStageName()
  const cover = dels.length ? Math.round((rows.length / (dels.length * 2)) * 100) : 0

  const head = (
    <FocusHead
      title={
        focus === 'delivered'
          ? `The ${dels.length} deliveries behind that number`
          : focus === 'unrated'
            ? 'The checks that were never filled in'
            : focus === 'spread'
              ? 'Every mark that made up that average'
              : `All ${defects.length} defect${defects.length === 1 ? '' : 's'} in this range`
      }
      onBack={onBack}
    >
      {fmtDate(range.from)} to {fmtDate(range.to)}. The rest of the report is hidden while you are looking at
      this.
    </FocusHead>
  )

  if (focus === 'delivered') {
    const late = dels.filter((x) => x.late)
    return (
      <>
        {head}
        <SectionHead>
          Delivered — {dels.length}, of which {late.length} late
        </SectionHead>
        <DataTable
          noun="deliveries"
          min={940}
          cols={[
            { l: '#', w: 40, f: 0, sort: false },
            { l: 'Date', w: 110, f: 0 },
            { l: 'Order', w: 150, f: 0 },
            { l: 'Client', w: 150, f: 0 },
            { l: 'Promise', w: 110, f: 0 },
            { l: 'Took', w: 110, f: 0 },
            { l: 'Outcome', w: 130, f: 0 },
            { l: 'Rated' },
          ]}
          rows={dels
            .slice()
            .sort((a, b) => +b.d - +a.d)
            .map((x, xi) => {
              const rated = rows.filter((y) => y.order === x.id)
              return {
                id: x.id,
                c: [
                  { v: xi + 1, mono: true, tone: 'gr' },
                  { v: fmtDate(x.d), mono: true, sort: +x.d },
                  { v: x.id, mono: true, s: x.pr },
                  { v: x.cl, small: true },
                  { v: `${x.slaH}h`, mono: true, sort: x.slaH },
                  { v: hh(x.hrs), mono: true, tone: x.late ? 'bad' : 'ok', sort: x.hrs },
                  x.late ? { v: 'Late', chip: 'd' } : { v: 'On time', chip: 'v' },
                  {
                    raw: (
                      <div className="text-13">
                        {rated.length === 2 ? (
                          <span className="text-success-strong">both checks rated</span>
                        ) : rated.length === 1 && rated[0] ? (
                          <span className="text-warning-strong">1 of 2 — {stageName(rated[0].stage)} only</span>
                        ) : (
                          <span className="text-destructive-strong">neither check rated</span>
                        )}
                      </div>
                    ),
                    sort: rated.length,
                  },
                ],
              }
            })}
          emptyText="Nothing was delivered in this range. Pick a longer range above to see what was delivered and rated."
        />
        <Note top={10}>
          Two checks are expected on every delivery — one on the search, one on the typing. The right-hand
          column is where the {cover}% coverage figure comes from.
        </Note>
      </>
    )
  }

  if (focus === 'unrated') {
    const gaps: { d: Delivery; st: string; who: string }[] = []
    dels.forEach((d) =>
      ['Search', 'Typing'].forEach((st) => {
        if (!rows.some((y) => y.order === d.id && y.stage === st))
          gaps.push({ d, st, who: d.byName?.[st] ?? 'unknown' })
      }),
    )
    const byWho: Record<string, number> = {}
    gaps.forEach((g) => (byWho[g.who] = (byWho[g.who] ?? 0) + 1))
    const peak = Math.max(1, ...Object.values(byWho))

    return (
      <>
        {head}
        <SectionHead>{gaps.length} checks were never filled in</SectionHead>
        <Banner tone="danger" title="This is the gap, and it is bigger than any score on the page">
          {gaps.length} of {dels.length * 2} checks have no rating at all. Nothing was recorded, so nothing
          can be reviewed — and every average on this report is drawn from the {cover}% that were. Making a
          rating mandatory before an order can be marked Sent closes this without asking anyone to work
          differently.
        </Banner>
        <Card padded top={14}>
          <Label>Whose work went unchecked</Label>
          {Object.entries(byWho)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12)
            .map(([n, c]) => (
              <BarRow
                key={n}
                cols="190px 1fr 70px"
                padding="5px 0"
                labelClass=""
                label={n}
                value={c}
                max={peak}
                tone="warn"
                rightClass="font-mono tabular-nums"
                right={c}
              />
            ))}
          <Note top={12}>
            Spread fairly evenly, which says the gap is a process problem rather than one person being
            skipped.{' '}
            <Press style={{ color: 'var(--primary)' }} onClick={onOpenRules}>
              The rule that fixes it
            </Press>
          </Note>
        </Card>
        <SectionHead>Every unrated check</SectionHead>
        <DataTable
          noun="checks"
          min={800}
          cols={[
            { l: '#', w: 40, f: 0, sort: false },
            { l: 'Delivered', w: 110, f: 0 },
            { l: 'Order', w: 160, f: 0 },
            { l: 'Client', w: 150, f: 0 },
            { l: 'Stage', w: 130, f: 0 },
            { l: 'Whose work' },
          ]}
          rows={gaps
            .sort((a, b) => +b.d.d - +a.d.d)
            .map((g, i) => ({
              id: `${g.d.id}-${g.st}-${i}`,
              c: [
                { v: i + 1, mono: true, tone: 'gr' },
                { v: fmtDate(g.d.d), mono: true, sort: +g.d.d },
                { v: g.d.id, mono: true, s: g.d.pr },
                { v: g.d.cl, small: true },
                { v: stageName(g.st), small: true },
                { v: g.who, small: true },
              ],
            }))}
          emptyText="Every check in this range has a rating. Pick a longer range above to look further back."
        />
      </>
    )
  }

  if (focus === 'spread') {
    const marks: number[] = []
    rows.forEach((x) => marks.push(x.acc, x.comp, x.fmt))
    const fives = marks.filter((m) => m === 5).length
    const sorted = people.slice().sort((a, b) => b.o - a.o)
    const lo = sorted.length ? Math.min(...sorted.map((x) => x.o)) : 0
    const hi = sorted.length ? Math.max(...sorted.map((x) => x.o)) : 0

    return (
      <>
        {head}
        <SectionHead>
          Every one of the {marks.length.toLocaleString()} marks behind {averageText(overall)}
        </SectionHead>
        <Card padded>
          <Label>How the marks fall</Label>
          <MarkSpread marks={marks} mode="team" />
          <Note top={12}>
            <b>{marks.length ? ((fives / marks.length) * 100).toFixed(0) : 0}% of all marks are a 5.</b> An
            average built from that cannot rank anyone — the question is not who scores lower, it is whether
            raters are willing to give a 3.
          </Note>
        </Card>
        <SectionHead>Everyone, best to worst — and how little separates them</SectionHead>
        <Card padded>
          {sorted.map((p) => {
            const pos = hi === lo ? 50 : ((p.o - lo) / (hi - lo)) * 100
            return (
              <BarGrid key={p.n} cols="170px 1fr 70px" gap={12} padding="5px 0">
                <span>{p.n}</span>
                <span
                  className="relative h-3.5 rounded-sm"
                  style={{ background: 'var(--border)' }}
                >
                  <span
                    className="absolute top-0.5 w-2.5 h-2.5 bg-primary"
                    style={{ left: `calc(${pos}% - 5px)`, borderRadius: '50%' }}
                  />
                </span>
                <span className="font-mono tabular-nums text-right">
                  {p.o.toFixed(2)}
                </span>
              </BarGrid>
            )
          })}
          <Note top={12}>
            The dots span the full width, but the scale underneath runs only from {lo.toFixed(2)} to{' '}
            {hi.toFixed(2)}. Stretching a {(hi - lo).toFixed(2)} range across a chart is how a flat measure
            gets mistaken for a meaningful one.
          </Note>
        </Card>
      </>
    )
  }

  const list = defects.slice().sort((a, b) => +b.d - +a.d)
  const reasons = reasonCounts(list)

  return (
    <>
      {head}
      <SectionHead>
        What the {list.length} defect{list.length === 1 ? ' was' : 's were'}
      </SectionHead>
      {reasons.length ? (
        <Card padded bottom={14}>
          <Label>Grouped by reason</Label>
          <List bare>
            {reasons.map(([why, n]) => (
              <ListItem
                key={why}
                icon={<span className={cx(n > 1 ? 'text-warning-strong' : 'text-muted-foreground', 'text-base')}>{n > 1 ? '⚑' : '·'}</span>}
                title={why}
                detail={
                  n > 1 ? (
                    <span className="text-warning-strong">
                      seen {n} times across the team — worth fixing in the process, not with one person
                    </span>
                  ) : undefined
                }
                right={<span className="font-mono tabular-nums">{n}</span>}
              />
            ))}
          </List>
        </Card>
      ) : null}
      <DataTable
        noun="defects"
        min={940}
        cols={[
          { l: '#', w: 40, f: 0, sort: false },
          { l: 'Date', w: 105, f: 0 },
          { l: 'Order', w: 150, f: 0 },
          { l: 'Who', w: 140, f: 0 },
          { l: 'Stage', w: 120, f: 0 },
          { l: 'Marks', w: 110, f: 0 },
          { l: 'What the rater said' },
        ]}
        rows={list.map((x, i) => ({
          id: `${x.order}-${i}`,
          c: [
            { v: i + 1, mono: true, tone: 'gr' },
            { v: fmtDate(x.d), mono: true, sort: +x.d },
            { v: x.order, mono: true, s: `${x.cl} · ${x.pr}` },
            {
              raw: (
                <>
                  <Press className="text-13 text-primary" onClick={() => onOpenPerson(x.onName)}>
                    {x.onName}
                  </Press>
                  <div className="tf-cell-sub">by {x.byName}</div>
                </>
              ),
              sort: x.onName,
            },
            { v: stageName(x.stage), small: true },
            { raw: <RatingMarks x={x} />, sort: x.acc + x.comp + x.fmt },
            { v: x.note ?? 'no reason recorded', small: true, tone: 'bad', s: x.crit ?? undefined },
          ],
        }))}
        emptyText="No defects were logged in this range — every mark was a 4 or 5. Pick a longer range above to look further back."
      />
      <Note top={10}>
        Click a name to see everything about that person. A reason appearing more than once is a process
        problem — the same mistake made by different people is not a coincidence.
      </Note>
    </>
  )
}
