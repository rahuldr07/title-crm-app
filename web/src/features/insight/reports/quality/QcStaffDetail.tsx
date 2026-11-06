import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { BarRow } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Banner, Empty } from '@/shared/ui/Banner'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { FocusHead, FocusKpis } from '@/features/insight/reports/FocusKpis'
import { RatingsTable } from '@/shared/ui/RatingsTable'
import { QcDefects, QcMarks, QcOverBudget } from './QcFocus'
import { averageText, reasonCounts, type RatedPerson, type StageWorkResult } from '@/domain/quality/quality'
import { standing } from '@/domain/quality/standing'
import type { QcEntry } from '@/data/quality'
import type { Range } from '@/shared/lib/range'
import { useStaff } from '@/domain/people/roster'
import { criteriaLost, ratersOf } from './qcStats'
import { QcStaffBudget } from './QcStaffBudget'
import { Inline, Note } from '@/shared/ui/Layout'
import { ratioText } from '@/shared/lib/format'
import { cx } from '@/shared/ui/style'

export function QcStaffDetail({
  name,
  rows,
  range,
  teamAvg,
  people,
  tw,
  onBack,
}: {
  name: string
  rows: QcEntry[]
  range: Range
  teamAvg: number | null
  people: RatedPerson[]
  tw: StageWorkResult
  onBack: () => void
}) {
  const [focus, setFocus] = useState('all')
  const navigate = useGo()
  const stageName = useStageName()
  const mine = rows.filter((x) => x.onName === name).sort((a, b) => +b.d - +a.d)
  const me = people.find((p) => p.n === name)
  const staff = useStaff().find((x) => x.n === name)

  const back = (
    <Btn variant="outline" size="sm" className="mb-3.5" onClick={onBack}>
      ← Everyone
    </Btn>
  )

  if (!mine.length || !me) {
    return (
      <>
        {back}
        <Card>
          <Empty icon="★">
            <b>{name}</b> has no ratings in this range. Widen the range, or check whether their work is being
            rated at all.
          </Empty>
        </Card>
      </>
    )
  }

  const defects = mine.filter((x) => x.defect)
  const below = mine.filter((x) => x.crit)
  const crit = criteriaLost(mine, below)
  const [topCrit] = crit

  const topReasons = reasonCounts(below)
  const raterRows = ratersOf(mine)
  const [topRater] = raterRows

  const gap = teamAvg === null ? 0 : me.o - teamAvg
  const thin = mine.length < 20
  const t = tw.people[name] ?? null
  const sd = t && teamAvg !== null ? standing(me.o, me.c, t, teamAvg) : null

  return (
    <>
      {back}

      <Card padded>
        <div className="flex flex-wrap items-center gap-3 pb-3">
          <Inline gap={12}>
            <Avatar
              name={name}
              style={{ width: 38, height: 38, fontSize: 'var(--text-sm)' }}
              title={staff ? 'Full profile' : undefined}
              onClick={
                staff ? () => navigate({ to: '/staff/$personId', params: { personId: staff.id } }) : undefined
              }
            />
            <div>
              <h2 className="m-0 text-lg">{name}</h2>
              <div className="text-muted-foreground text-13">
                {staff ? staff.dep.map(stageName).join(', ') : 'no longer on staff'} · {mine.length} ratings · {range.label}
              </div>
            </div>
          </Inline>
          {staff ? (
            <div className="ml-auto">
              <Btn size="sm" onClick={() => navigate({ to: '/staff/$personId', params: { personId: staff.id } })}>
                Full profile
              </Btn>
            </div>
          ) : null}
        </div>

        {sd && t ? (
          <Banner
            tone={sd[1] === 'v' ? 'success' : sd[1] === 'd' ? 'danger' : 'warning'}
            title={
              <>
                <Chip kind={sd[1]}>{sd[0]}</Chip> {sd[2]}
              </>
            }
          >
            Quality {me.o.toFixed(2)} against a team {averageText(teamAvg)}, and inside budget on {t.onBudget}% of{' '}
            {t.c} stages — a median {ratioText(t.ratio)} the time allowed.
          </Banner>
        ) : null}

        <Banner
          tone={Math.abs(gap) < 0.05 ? 'info' : gap < 0 ? 'warning' : 'success'}
          title={
            <>
              {Math.abs(gap) < 0.05 ? '= ' : gap < 0 ? '▾ ' : '▴ '}
              {Math.abs(gap) < 0.05
                ? 'Indistinguishable from everyone else'
                : gap < 0
                  ? `${Math.abs(gap).toFixed(2)} below the team average`
                  : `${gap.toFixed(2)} above the team average`}
            </>
          }
          bottom={0}
        >
          {me.o.toFixed(2)} against {averageText(teamAvg)} across everyone.{' '}
          {Math.abs(gap) < 0.15
            ? 'On a scale where almost every mark is a 5, a gap this small is noise — read the reasons below, not the number.'
            : gap < 0
              ? 'Large enough to be worth a conversation, if the reasons below show a pattern.'
              : 'Consistently clean work in this range.'}
          {thin ? ` Only ${mine.length} ratings, so treat all of this as indicative.` : ''}
        </Banner>
      </Card>

      <FocusKpis
        focus={focus}
        onFocus={setFocus}
        cards={[
          {
            key: 'all',
            title: 'Quality',
            value: me.o.toFixed(2),
            detail: `${mine.length} ratings`,
            count: mine.length,
          },
          {
            key: 'defects',
            title: 'Defects',
            value: <span className={defects.length ? 'text-destructive-strong' : 'text-success-strong'}>{defects.length}</span>,
            tone: defects.length ? 'bad' : undefined,
            detail: 'a 3 or below',
            count: defects.length,
          },
          {
            key: 'over',
            title: 'Inside budget',
            value: t ? <span className={t.onBudget >= 70 ? 'text-success-strong' : 'text-warning-strong'}>{t.onBudget}%</span> : '—',
            tone: t && t.onBudget < 70 ? 'warn' : undefined,
            detail: t ? `${t.c - t.over} of ${t.c} stages` : 'no stage work in range',
            count: t ? t.over : 0,
          },
          {
            key: 'late',
            title: 'Late deliveries they overran on',
            value: t ? <span className={t.causedLate ? 'text-destructive-strong' : 'text-success-strong'}>{t.causedLate}</span> : '—',
            tone: t && t.causedLate ? 'bad' : undefined,
            detail: t ? 'their stage went over on a late order' : '',
            count: t ? t.causedLate : 0,
          },
        ]}
      />

      {focus !== 'all' ? (
        <>
          <FocusHead
            title={
              focus === 'defects'
                ? `Showing the ${defects.length} rating${defects.length === 1 ? '' : 's'} that logged a defect`
                : focus === 'over'
                  ? `Showing the ${t?.over ?? 0} stage${t?.over === 1 ? '' : 's'} that went over budget`
                  : `Showing the ${t?.causedLate ?? 0} late deliver${t?.causedLate === 1 ? 'y' : 'ies'} their stage overran on`
            }
            onBack={() => setFocus('all')}
          >
            Everything above is unchanged — only the list below is filtered.
          </FocusHead>

          {focus === 'defects' ? <QcDefects defects={defects} /> : null}
          {focus === 'over' && t ? <QcOverBudget work={t} lateOnly={false} /> : null}
          {focus === 'late' && t ? <QcOverBudget work={t} lateOnly /> : null}
        </>
      ) : (
        <>
      <div className="pair mt-4">
        <Card padded>
          <Label>Where the marks come off</Label>
          <Note margin="6px 0 12px">
            {below.length
              ? `${below.length} rating${below.length === 1 ? '' : 's'} dropped below 5. This is which criterion caused it.`
              : 'Every rating in this range was a straight 5 on all three criteria.'}
          </Note>
          {crit.map((c) => (
            <BarRow
              key={c.c}
              cols="118px 1fr 92px"
              gap={11}
              label={c.c}
              value={c.n}
              max={below.length}
              tone={c.n && c.c === topCrit?.c ? 'warn' : undefined}
              right={
                <>
                  {c.avg.toFixed(2)} {c.n ? <span className="text-muted-foreground">· {c.n}</span> : null}
                </>
              }
            />
          ))}
          {below.length && topCrit && topCrit.n >= 2 ? (
            <Note top={12}>
              <b>{topCrit.c}</b> accounts for {Math.round((topCrit.n / below.length) * 100)}% of the marks
              lost — that is the thing to coach, not the average.
            </Note>
          ) : null}
        </Card>

        <QcMarks ratings={mine} />

      </div>

      <Card padded>
        <Label>Who did the rating</Label>
        {raterRows.map((x) => (
          <BarRow
            key={x.n}
            cols="190px 1fr 110px"
            labelClass=""
            label={<b>{x.n}</b>}
            value={x.c}
            max={mine.length}
            right={
              <>
                {x.c} · avg {x.avg.toFixed(2)}
              </>
            }
          />
        ))}
        <Note top={12}>
          {topRater &&
          raterRows.length > 1 &&
          Math.max(...raterRows.map((x) => x.avg)) - Math.min(...raterRows.map((x) => x.avg)) > 0.2
            ? `Worth noticing: their raters do not agree with each other — ${topRater.n} averages ${topRater.avg.toFixed(2)} while another averages ${Math.min(...raterRows.map((x) => x.avg)).toFixed(2)}. On a flat scale, who checks the work can matter more than who did it.`
            : 'Their raters are broadly consistent with one another, so the score is more likely about the work than about who checked it.'}
        </Note>
      </Card>

      {topReasons.length ? (
        <>
          <SectionHead>Why the marks came off, most common first</SectionHead>
          <Card>
            <List bare>
              {topReasons.map(([why, n]) => (
                <ListItem
                  key={why}
                  icon={<span className={cx(n > 1 ? 'text-warning-strong' : 'text-muted-foreground', 'text-base')}>{n > 1 ? '⚑' : '·'}</span>}
                  title={why}
                  detail={n > 1 ? <span className="text-warning-strong">happened {n} times in this range — a habit, not a slip</span> : 'once'}
                  right={<span className="font-mono tabular-nums">{n}</span>}
                />
              ))}
            </List>
          </Card>
          <Note top={10}>
            A repeated reason is worth a five-minute conversation; a one-off usually is not. That distinction
            is the difference between coaching and nagging.
          </Note>
        </>
      ) : null}

      {t ? <QcStaffBudget t={t} /> : null}

      <SectionHead>Every rating in range</SectionHead>
      <RatingsTable rows={mine} legend highlightDefectsOnly />
        </>
      )}
    </>
  )
}
