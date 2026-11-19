import { useStageName } from '@/domain/company/naming'
import { BarList } from '@/shared/ui/BarCharts'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { Loading, SkeletonLines, SkeletonValue } from '@/shared/ui/Skeleton'
import type { QcEntry } from '@/data/quality'
import type { CheckKind } from './personDetail'
import { QC_SCALE, averageText } from '@/domain/quality/quality'
import { fmtDate } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'

const LATEST = 10

export function PersonQualityTab({
  name,
  withheld,
  rated,
  qavg,
  teamAvg,
  loading,
  rangeLabel,
  onChecks,
}: {
  name: string
  withheld: string | null
  rated: QcEntry[]
  qavg: number | null
  teamAvg: number | null
  loading: boolean
  rangeLabel: string
  onChecks: (kind: CheckKind) => void
}) {
  const stageName = useStageName()
  if (withheld)
    return (
      <Card padded top={16}>
        <Note margin={0}>{withheld}</Note>
      </Card>
    )
  const busy = loading ? <SkeletonValue className="w-16" /> : null
  const defects = rated.filter((x) => x.defect).length
  const latest = [...rated].sort((a, b) => +b.d - +a.d).slice(0, LATEST)
  const word = (score: number) => QC_SCALE.find(([s]) => s === Math.round(score))
  const first = name.split(' ')[0] ?? name

  return (
    <>
      <Kpis style={{ marginTop: 16 }}>
        <Kpi
          title="Average rating"
          value={busy ?? (qavg === null ? '—' : `${averageText(qavg)} of 5`)}
          detail={teamAvg === null ? undefined : `Team average ${averageText(teamAvg)}`}
          hint="Every rating on their work"
          onClick={() => onChecks('all')}
        />
        <Kpi title="Rated in the period" value={busy ?? rated.length} detail={rangeLabel} />
        <Kpi title="Defects" value={busy ?? (rated.length ? defects : '—')} tone={defects ? 'bad' : undefined} detail="A 3 or below" hint="The ones scored 3 or below" onClick={() => onChecks('defect')} />
      </Kpis>

      {loading ? (
        <Loading>
          <Card padded top={16}>
            <SkeletonLines lines={4} className="h-[127px]" />
          </Card>
        </Loading>
      ) : rated.length ? (
        <>
          {qavg !== null && teamAvg !== null ? (
            <Card top={16}>
              <CardHead title="Against the team average" />
              <CardBody>
              <BarList
                label="Average rating against the team average"
                max={5}
                rows={[
                  { id: 'me', label: first, segs: [{ tone: 'accent', value: qavg }], value: averageText(qavg) },
                  { id: 'team', label: 'Team', segs: [{ tone: 'rest', value: teamAvg }], value: averageText(teamAvg) },
                ]}
              />
              </CardBody>
            </Card>
          ) : null}
          <SectionHead>Latest ratings</SectionHead>
          <List>
            {latest.map((x, i) => {
              const w = word(x.score)
              return (
                <ListItem
                  key={`${x.order}-${x.stage}-${i}`}
                  icon={<Chip kind={w?.[2] ?? 'n'}>{`${x.score} · ${w?.[1] ?? ''}`}</Chip>}
                  title={`${x.order} · ${stageName(x.stage)}`}
                  detail={`${x.cl} · rated by ${x.byName} · ${fmtDate(x.d)}`}
                  below={x.note ? <q>{x.note}</q> : undefined}
                />
              )
            })}
          </List>
        </>
      ) : (
        <Card padded top={16}>
          <Note margin={0}>No ratings in this range. Either their work was not checked, or they do not do work that gets checked.</Note>
        </Card>
      )}
    </>
  )
}
