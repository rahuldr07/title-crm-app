import { useParams, useSearch } from '@tanstack/react-router'
import { Refusal } from '@/shared/ui/Banner'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useBudgetHelp } from '@/shared/hooks/useBudgetHelp'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useStaff, findPerson } from '@/domain/people/roster'
import { usePerms, useRoles } from '@/domain/auth/roles'
import { useLevels } from '@/domain/assignment/levels'
import { usePersonDayLoad } from '@/domain/orders/usePersonDayLoad'
import { qcAverage, type StageWork } from '@/domain/quality/quality'
import { standing } from '@/domain/quality/standing'
import { DEFAULT_RANGE, inRange, resolveRange } from '@/shared/lib/range'
import { mayVisit, STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { capWords } from '@/domain/auth/capWords'
import { useDeliveries } from '@/shared/hooks/useDeliveries'
import { useQcLog } from '@/shared/hooks/useQcLog'
import { useStageWork } from '@/shared/hooks/useStageWork'
import { CHECK_TITLE, checksOf, ownStanding, PERFORMANCE_WITHHELD, personAccess, tabsFor, type CheckKind, type PersonTab } from './personDetail'
import { PersonHead } from './PersonHead'
import { PersonOverview } from './PersonOverview'
import { PersonWorkTab } from './PersonWorkTab'
import { ProfileInsights } from '@/features/configure/people/ProfileInsights'
import { PersonQualityTab } from './PersonQualityTab'
import { PersonAccessTab } from './PersonAccessTab'
import { PersonTimeTab } from './PersonTimeTab'
import { ChecksModal, StagesModal } from './PersonModals'
import { usePersonMoves } from './PersonLifecycle'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'

export default function PersonDetailRoute() {
  const { personId } = useParams({ from: '/people/$personId' })
  return <PersonDetail key={personId} personId={personId} />
}

function PersonDetail({ personId }: { personId: string }) {
  const navigate = useGo()
  const { me, can, account } = useSession()
  const { openModal } = useUi()
  const budgetHelp = useBudgetHelp()
  const { editStaff } = useStaffEditor()
  const staff = useStaff()
  const perms = usePerms()
  const roles = useRoles()
  const levelsApi = useLevels(me)
  const { tab: asked } = useSearch({ from: '/people/$personId' })
  const setTab = (next: PersonTab) => navigate({ to: '/people/$personId', params: { personId }, search: { tab: next } })

  const person = findPerson(staff, personId)
  const work = usePersonDayLoad(person)
  const [fault, refuse] = useRefusal()
  const moves = usePersonMoves(person, refuse)

  const history = useDeliveries()
  const qcLog = useQcLog()
  const range = resolveRange(DEFAULT_RANGE)
  const stageWork = useStageWork(range)

  const shown = menuFor(whoOf(me)).flatMap((g) => g.t.map((t) => t.to))
  const parent = shown.includes('/people') ? { to: '/people', label: 'People' } : shown.includes('/team') ? { to: '/team', label: 'Team' } : undefined

  if (!person) {
    const back = parent ?? { to: '/team', label: 'Team' }
    return <NotFoundRecord what="person" backTo={back.to} backLabel={back.label} />
  }

  const log = qcLog.data ?? []
  const access = personAccess(me.id, person.id, can)
  const tabs = tabsFor(access)
  const tab = tabs.find((x) => x === asked) ?? (access.edit ? 'Overview' : tabs[0])
  const withheld = access.performance ? null : PERFORMANCE_WITHHELD

  const rated = withheld ? [] : log.filter((x) => x.onName === person.n && inRange(x.d, range))
  const teamRows = log.filter((x) => inRange(x.d, range))

  const t: StageWork | null = withheld ? null : (stageWork.people[person.n] ?? null)
  const qavg = qcAverage(rated)
  const teamAvg = qcAverage(teamRows)
  const sd = qavg !== null && teamAvg !== null && t ? standing(qavg, rated.length, t, teamAvg) : null
  const role = roles.find((x) => x.id === person.r)
  const dis = person.active === false
  const isMe = person.id === me.id
  const loading = qcLog.isPending || history.isPending


  const edit = access.edit ? () => editStaff(person.id) : undefined
  const toRoles = () => navigate({ to: '/settings/$section', params: { section: 'roles' } })
  const toReports = () => navigate({ to: '/reports', search: { tab: 'Work', sw: person.id } })

  const openStages = () =>
    openModal({
      title: `${person.n} — ${work.given} stage${work.given === 1 ? '' : 's'} today`,
      body: <StagesModal items={[...work.items].sort((a, b) => a.hr - b.hr)} cap={person.cap} />,
    })

  const openChecks = (kind: CheckKind) => {
    const set = checksOf(kind, rated)
    openModal({
      title: `${person.n} — ${CHECK_TITLE[kind].toLowerCase()} · ${set.length}`,
      body: <ChecksModal set={set} rangeLabel={range.label} />,
    })
  }

  const head = (
    <PageHead
      {...(parent ? { parent } : {})}
      title={person.n}
      actions={edit ? <Btn onClick={edit}>Edit</Btn> : undefined}
      more={[
        ...(mayVisit(me, 'reports') ? [{ label: 'In Reports', onSelect: toReports }] : []),
        ...(access.edit ? [{ label: 'Roles', onSelect: toRoles }, ...moves] : []),
      ]}
      tabs={tab ? <Tabs id="person" tabs={tabs} value={tab} onChange={setTab} /> : undefined}
    />
  )

  if (!tab)
    return (
      <>
        {head}
        <Refusal cap={STAFF_CAPABILITY} what={`open ${person.n}’s record`} words={`${capWords(STAFF_CAPABILITY)} or ${capWords('assign')}`} />
      </>
    )

  return (
    <>
      {head}
      <Fault text={fault} />
      <PersonHead person={person} sd={sd && isMe ? ownStanding(sd) : sd} dis={dis} isMe={isMe} mayEdit={!!edit} />

      <div className="mt-4">
        <TabPanel id="person" index={tabs.indexOf(tab)}>
          {tab === 'Overview' ? (
            <PersonOverview
              person={person}
              isMe={isMe}
              personal={access.personal}
              levelsApi={levelsApi}
              onOpenLevel={
                mayVisit(me, 'assign')
                  ? (levelId) => {
                      levelsApi.select(levelId)
                      navigate({ to: '/settings/$section', params: { section: 'assignment' }, search: { tab: 'Levels' } })
                    }
                  : undefined
              }
              onRole={access.edit && role ? () => navigate({ to: '/roles/$roleId', params: { roleId: role.id } }) : undefined}
              links={[
                ...(mayVisit(me, 'time') ? [{ label: 'Team time', go: () => navigate({ to: '/time' }) }] : []),
                ...(mayVisit(me, 'reports') ? [{ label: 'Their work in Reports', go: toReports }] : []),
                ...(mayVisit(me, 'payslips') && can('pricing') ? [{ label: 'Their payslips', go: () => navigate({ to: '/payslips/$personId', params: { personId: person.id } }) }] : []),
              ]}
            />
          ) : null}
          {tab === 'Work' ? <ProfileInsights person={person} self={isMe} time={access.time} /> : null}
          {tab === 'Work' ? (
            <PersonWorkTab
              person={person}
              work={work}
              t={t}
              withheld={withheld}
              loading={loading}
              rangeLabel={range.label}
              covered={!account}
              onStages={openStages}
              onBudgetHelp={budgetHelp}
              onOpenOrder={(orderId) => navigate({ to: '/orders/$orderId', params: { orderId } })}
            />
          ) : null}
          {tab === 'Quality' ? (
            <PersonQualityTab name={person.n} withheld={withheld} rated={rated} qavg={qavg} teamAvg={teamAvg} loading={loading} rangeLabel={range.label} onChecks={openChecks} />
          ) : null}
          {tab === 'Time' ? <PersonTimeTab person={person} /> : null}
          {tab === 'Access' ? (
            <PersonAccessTab person={person} role={role} perms={perms} dis={dis} onEdit={edit} onRoles={access.edit ? toRoles : undefined} />
          ) : null}
        </TabPanel>
      </div>
    </>
  )
}
