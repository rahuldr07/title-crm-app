import { useStageName } from '@/domain/company/naming'
import { Meter, BarGrid } from '@/shared/ui/Bar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DetailList, DetailRow } from '@/shared/ui/DetailList'
import { Anchor } from '@/shared/ui/Anchor'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Loading, Skeleton, SkeletonText, SkeletonValue } from '@/shared/ui/Skeleton'
import type { Person } from '@/data/types'
import { COVSTAGES } from '@/data/org'
import type { LiveWork } from '@/domain/orders/liveWork'
import type { DayLoad } from '@/domain/orders/dayLoad'
import type { useLevels } from '@/domain/assignment/levels'
import { averageText, type StageWork, type standing } from '@/domain/quality/quality'
import { PersonStatutory } from './PersonStatutory'
import { PersonPay } from './PersonPay'
import { useStaffBook } from '@/domain/people/staffBook'
import { PersonLevelCard } from './PersonLevelCard'
import { PersonOnboarding } from './PersonOnboarding'
import { CONTACT_WITHHELD, capacityNote, contactRows, deskNote, emergencyView, offFloor, ownStanding } from './personDetail'
import { availOn } from '@/domain/leave/leave'
import { now } from '@/shared/lib/clock'
import { AVAIL } from '@/data/people'
import { labelOf } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'

const STANDING_TONE = { v: 'success', d: 'danger', r: 'warning', b: 'info', n: 'info' } as const

export function PersonOverview({
  person,
  work,
  dwork,
  t,
  qavg,
  teamAvg,
  sd,
  ratedCount,
  rangeLabel,
  loading,
  withheld,
  maySeePersonal,
  isMe,
  levelsApi,
  onOpenLevel,
  onTab,
  onEdit,
}: {
  person: Person
  work: DayLoad
  dwork: LiveWork['dwork']
  t: StageWork | null
  qavg: number | null
  teamAvg: number | null
  sd: ReturnType<typeof standing> | null
  ratedCount: number
  rangeLabel: string
  loading: boolean
  withheld: string | null
  maySeePersonal: boolean
  isMe: boolean
  levelsApi: ReturnType<typeof useLevels>
  onOpenLevel: ((levelId: string) => void) | undefined
  onTab: (tab: 'Work' | 'Quality') => void
  onEdit: (() => void) | undefined
}) {
  const stageName = useStageName()
  const serverStaff = useStaffBook().server
  const emergency = emergencyView(person, maySeePersonal)
  const avail = availOn(person, now())
  const away = avail !== 'ok'
  const shownSd = sd && isMe ? ownStanding(sd) : sd
  const their = isMe ? 'Your' : 'Their'
  return (
    <>
      <Kpis style={{ marginTop: 16 }}>
        <Kpi
          title="Today"
          value={work.given}
          detail={away ? `${labelOf(AVAIL, avail)[0].toLowerCase()} today${work.carried ? ` · ${work.carried} carried in wait` : ''}` : work.carried ? `given today, with ${work.carried} carried in · ${work.load} of a ${work.cap} target` : `of a ${work.cap} target`}
          hint={`${their} day, stage by stage`}
          onClick={() => onTab('Work')}
        />
        <Kpi
          title="Completed"
          value={<span className="text-success-strong">{work.done}</span>}
          detail={`${work.pct}% of ${isMe ? 'your' : 'their'} day`}
          hint={`${their} day, stage by stage`}
          onClick={() => onTab('Work')}
        />
        <Kpi
          title={isMe ? 'On your desk' : 'On their desk'}
          value={<span className={work.onDesk ? 'text-warning-strong' : 'text-success-strong'}>{work.onDesk}</span>}
          tone={work.onDesk ? 'warn' : undefined}
          detail={deskNote(work)}
          hint="What is still open"
          onClick={() => onTab('Work')}
        />
        <Kpi
          title="Quality"
          value={withheld ? '—' : loading ? <SkeletonValue className="w-16" /> : averageText(qavg)}
          detail={
            withheld ? (
              'a personal record — why it is not shown'
            ) : loading ? (
              <SkeletonText className="w-4/5" />
            ) : (
              `${ratedCount} rating${ratedCount === 1 ? '' : 's'} · ${rangeLabel}`
            )
          }
          hint={withheld ? 'Who can see it' : 'Every rating and why marks came off'}
          onClick={() => onTab('Quality')}
        />
      </Kpis>

      {maySeePersonal ? <PersonOnboarding person={person} isMe={isMe} onEdit={onEdit} /> : null}

      {loading && !withheld && person.dep.length ? (
        <Card padded top={16}>
          <Loading>
            <Skeleton className="h-[69px] rounded-md" />
          </Loading>
        </Card>
      ) : shownSd && qavg !== null && t ? (
        <>
          <Banner
            tone={STANDING_TONE[shownSd[1]]}
            title={
              <>
                <Chip kind={shownSd[1]}>{shownSd[0]}</Chip> {shownSd[2]}
              </>
            }
            action={
              <Btn variant="outline" size="sm" onClick={() => onTab('Quality')}>
                The detail
              </Btn>
            }
            top={16}
          >
            {isMe ? 'Your quality' : 'Quality'} {qavg.toFixed(2)} against a team {averageText(teamAvg)}; inside budget on {t.onBudget}% of {t.c}{' '}
            stages where others on the same stages manage {t.expected}%.
          </Banner>
        </>
      ) : null}

      <div className="mt-4 grid items-start gap-5 min-[1081px]:grid-cols-2">
        <Card padded>
          <Label>Contact and emergency</Label>
          <DetailList
            gap={14}
            rows={contactRows(person, maySeePersonal).map(([k, v]): [string, React.ReactNode] => [
              k,
              <span className="wrap-anywhere">{v}</span>,
            ])}
          />
          {emergency.kind === 'known' ? (
            <DetailRow
              gap={14}
              last
              label="Emergency contact"
              value={
                <span>
                  {emergency.emg.n}, {emergency.emg.rel} ·{' '}
                  <Anchor className="font-mono tabular-nums text-primary" href={`tel:${emergency.emg.mob.replace(/[^\d+]/g, '')}`}>
                    {emergency.emg.mob}
                  </Anchor>
                  <span className="block text-13">Called first if something happens here.</span>
                </span>
              }
            />
          ) : emergency.kind === 'none' ? (
            <Banner tone="warning" top={12}>
              <b>No emergency contact on record.</b> {isMe ? 'Ask a company admin to add one, so somebody is called if something happens here.' : 'This is the field nobody misses until the day it is needed.'}
            </Banner>
          ) : (
            <Note margin="10px 0 0">
              {CONTACT_WITHHELD}
            </Note>
          )}
        </Card>

        {serverStaff ? (
          <PersonPay personId={person.id} maySeePersonal={maySeePersonal} />
        ) : (
          <PersonStatutory
            person={person}
            maySeePersonal={maySeePersonal}
          />
        )}
      </div>

      {offFloor(person) ? null : (
      <div className="mt-4 grid items-start gap-5 min-[1081px]:grid-cols-2">
        <Card padded>
          <Label>{isMe ? 'Where you work' : 'Where they work'}</Label>
          {person.dep.length ? (
            person.dep.map((d) => {
              const st = work.stages[d] ?? { done: 0, pend: 0 }
              const dept = dwork[d]
              return (
                <BarGrid key={d} cols="130px 1fr 120px" gap={12} padding="7px 0">
                  <span>
                    <b>{stageName(d)}</b>
                  </span>
                  <Meter value={st.done + st.pend} max={Math.max(1, work.given)} />
                  <span className="font-mono tabular-nums text-right">
                    {st.done + st.pend} today
                    {dept?.staff ? ` · team of ${dept.staff.length}` : ''}
                  </span>
                </BarGrid>
              )
            })
          ) : (
            <Note margin={0}>
              No department, so the assignment engine can never pick them.{' '}
              {onEdit ? (
                <>
                  <LinkButton onClick={onEdit}>Fix that</LinkButton>
                  .
                </>
              ) : (
                'Someone who can manage staff records can add one.'
              )}
            </Note>
          )}
          {person.dep.length === 1 ? (
            <Note top={12}>
              In one department only, so {stageName(person.dep[0] ?? '')} is a person short on the days {isMe ? 'you are' : 'they are'} away.
            </Note>
          ) : null}
        </Card>

        <Card padded>
          <Label>Capacity</Label>
          <Inline align="baseline" gap={8} className="mt-2 mb-2.5 mx-0">
            <b className="font-mono tabular-nums text-display">
              {work.load}
            </b>
            <span>of {work.cap} today</span>
          </Inline>
          <Meter
            value={work.load}
            max={work.cap}
            tone={work.room && !away ? 'ok' : 'warn'}
          />
          <Note top={12}>{capacityNote(work, avail, isMe)}</Note>
          <Note>{their} target is set on {isMe ? 'your' : 'their'} record, not by the department.</Note>
        </Card>

        {person.dep.some((d) => COVSTAGES.includes(d)) ? (
          <PersonLevelCard person={person} isMe={isMe} levelsApi={levelsApi} onOpenLevel={onOpenLevel} />
        ) : null}
      </div>
      )}
    </>
  )
}
