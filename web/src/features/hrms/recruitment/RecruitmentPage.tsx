import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Btn, LinkButton, Pill } from '@/shared/ui/Button'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { HiringBoard } from './HiringBoard'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import { HIRESTAGES } from '@/data/hrms'
import { fmtDate } from '@/shared/lib/format'
import { OpeningForm } from '@/features/hrms/recruitment/forms/OpeningForm'
import { CandidateForm } from '@/features/hrms/recruitment/forms/CandidateForm'
import { addCandidate, addOpening, freeSeats, inStage, moveBack, moveCandidate, oldestFirst, prevStage, stageMoveRefusal, useBoard } from './hiring'
import { CandidatePanel, outcomeOf } from './CandidatePanel'
import { Chip } from '@/shared/ui/Chip'
import type { Candidate, Opening } from '@/data/types'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useHiringBook } from '@/domain/recruitment/hiringBook'
import { ServerHiring } from './server/ServerHiring'
import { FilterBar } from '@/shared/ui/FilterBar'

const dupesOf = (list: readonly Candidate[]) => {
  const n = new Map<string, number>()
  list.forEach((c) => n.set(c.n.trim().toLowerCase(), (n.get(c.n.trim().toLowerCase()) ?? 0) + 1))
  return (c: Candidate) => n.get(c.n.trim().toLowerCase()) ?? 1
}

const BOARD_STAGES = HIRESTAGES.filter((st) => st !== 'Joined')
type View = 'Pipeline' | 'Joined and out' | 'Open positions'

const VIEWS: View[] = ['Pipeline', 'Joined and out', 'Open positions']

function Recruitment() {
  const stageName = useStageName()
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const navigate = useGo()
  const { candidates, openings, moved } = useBoard()
  const { job = 'all' } = useSearch({ from: '/hiring' })
  const setJob = (j: string) => navigate({ to: '/hiring', search: j === 'all' ? {} : { job: j }, replace: true })

  const active = job === 'all' || openings.some((o) => o.id === job) ? job : 'all'
  const forRole = candidates.filter((c) => active === 'all' || c.job === active)
  const shown = forRole.filter((c) => !c.staff && !c.out)
  const closed = forRole.filter((c) => c.staff || c.out)
  const seats = openings.reduce((a, o) => a + freeSeats(o, candidates), 0)

  const [tab, setTabView] = useState<View>('Pipeline')
  const timesOf = dupesOf(candidates)

  const onMove = (c: Candidate, to: string) => (to === prevStage(c.stage) ? moveBack(me, c.id) : moveCandidate(me, c.id))

  const pillLabel = (o: Opening) =>
    openings.filter((x) => x.dep === o.dep).length > 1 ? o.title : stageName(o.dep)

  const openCandidate = (c: Candidate) => openModal({ title: c.n, body: <CandidatePanel id={c.id} times={timesOf(c)} /> })

  const roles = (
    <FilterBar label="Which role" facets={<>
      <Pill on={active === 'all'} count={candidates.length} onClick={() => setJob('all')}>
        All roles
      </Pill>
      {openings.map((o) => (
        <Pill
          key={o.id}
          on={active === o.id}
          count={candidates.filter((c) => c.job === o.id).length}
          onClick={() => setJob(o.id)}
          title={`${o.title} · ${stageName(o.dep)}`}
        >
          {pillLabel(o)}
        </Pill>
      ))}
    </>} />
  )

  const raise = () =>
    openModal({
      title: 'New opening',
      body: (
        <OpeningForm
          raisedBy={me.n}
          onCancel={closeModal}
          onSubmit={(draft) => {
            const { refused } = addOpening(me, draft)
            if (refused) return refused
            closeModal()
            toast({ title: 'Opening raised', rec: draft.title.trim(), text: `${draft.n} seat${draft.n === 1 ? '' : 's'} open.` })
            return null
          }}
        />
      ),
    })

  const apply = () =>
    openModal({
      title: 'Add a candidate',
      body: (
        <CandidateForm
          openings={openings}
          job={active}
          onCancel={closeModal}
          onSubmit={(draft) => {
            const { refused } = addCandidate(me, draft)
            if (refused) return refused
            closeModal()
            setTabView('Pipeline')
            toast({ title: 'Candidate added', rec: draft.n.trim(), text: 'At Applied.' })
            return null
          }}
        />
      ),
    })

  return (
    <>
      <PageHead
        band
        title="Recruitment"
        sub={`${seats} position${seats === 1 ? '' : 's'} open across ${openings.length} role${
          openings.length === 1 ? '' : 's'
        } · ${shown.length} ${shown.length === 1 ? 'person' : 'people'} in the pipeline`}
        actions={
          <>
              <Btn variant="outline" onClick={raise}>＋ New opening</Btn>
              <Btn onClick={apply} disabled={!openings.length} why="Raise an opening first; a candidate applies to one.">＋ Candidate</Btn>
          </>
        }
        tabs={<Tabs id="hiring" tabs={[['Pipeline', shown.length || null], ['Joined and out', closed.length || null], ['Open positions', openings.length || null]] as [View, number | null][]} value={tab} onChange={setTabView} />}
      />

      <TabPanel id="hiring" index={VIEWS.indexOf(tab)}>
        {tab === 'Pipeline' ? (
          <>
            {roles}
            {shown.length ? (
              <HiringBoard
                fill={false}
                label="Candidates by stage"
                columns={BOARD_STAGES.map((st) => ({ key: st, label: st, empty: st === 'Applied' ? 'Nobody new.' : `Nobody at ${st}.` }))}
                items={oldestFirst(shown, moved)}
                idOf={(c) => c.id}
                columnOf={(c) => c.stage}
                nameOf={(c) => c.n}
                canMove={stageMoveRefusal}
                onMove={onMove}
                renderCard={(c) => {
                  const times = timesOf(c)
                  return (
                    <>
                      <LinkButton className="justify-start text-left font-semibold" label={`Open ${c.n}, ${c.exp} yr${c.exp === 1 ? '' : 's'} · ${c.src}`} onClick={() => openCandidate(c)}>
                        {c.n}
                      </LinkButton>
                      <span className="text-13">
                        {c.exp} yr{c.exp === 1 ? '' : 's'} · {c.src}
                      </span>
                      <span className="text-13">{inStage(c, moved)}</span>
                      {times > 1 ? <span className="text-13 text-warning-text">Possible duplicate ({times})</span> : c.note ? <span className="text-13">{c.note}</span> : null}
                    </>
                  )
                }}
              />
            ) : (
              <Card padded>
                <Note size="body" margin={0}>
                  {forRole.length ? 'Nobody left in the pipeline for this role. See Joined and out.' : 'Nobody has applied yet.'}
                </Note>
              </Card>
            )}
          </>
        ) : tab === 'Joined and out' ? (
          <>
            {roles}
            {closed.length ? (
              <List>
                {closed.map((c) => (
                  <ListItem
                    key={c.id}
                    onClick={() => openCandidate(c)}
                    icon={<Chip kind={c.staff ? 'v' : c.out?.k === 'rejected' ? 'd' : 'n'}>{outcomeOf(c)}</Chip>}
                    title={c.n}
                    detail={c.out ? `${c.out.why} · left at ${c.stage} · ${c.out.by}, ${fmtDate(c.out.at)}` : `${c.exp} yr${c.exp === 1 ? '' : 's'} · ${c.src}`}
                  />
                ))}
              </List>
            ) : (
              <Card padded>
                <Note size="body" margin={0}>Nobody has joined or left the pipeline yet. Open a card on the board to reject, mark withdrawn or move someone back.</Note>
              </Card>
            )}
          </>
        ) : (
        <List>
          {openings.map((o) => {
            const mine = candidates.filter((c) => c.job === o.id)
            const atOffer = mine.filter((c) => c.stage === 'Offer' || c.stage === 'Verification').length
            return (
              <ListItem
                key={o.id}
                onClick={() => {
                  setJob(o.id)
                  setTabView('Pipeline')
                }}
                icon={<span className="font-semibold text-primary text-13 whitespace-nowrap">{o.n - freeSeats(o, candidates)} of {o.n} filled</span>}
                title={o.title}
                detail={
                  <>
                    <span className="block">
                      {stageName(o.dep)} · {o.type} · opened {fmtDate(o.open)} by {o.by}
                    </span>
                    <span className="block">{o.why}</span>
                  </>
                }
                right={
                  <span className="text-13">
                    {mine.length} in pipeline
                    <br />
                    {atOffer} at offer
                  </span>
                }
              />
            )
          })}
        </List>
        )}
      </TabPanel>
    </>
  )
}

export default function RecruitmentRoute() {
  const book = useHiringBook()
  const seed = (
    <RequireCap cap="people">
      <ErrorBoundary what="Recruitment">
        <Recruitment />
      </ErrorBoundary>
    </RequireCap>
  )
  return (
    <ErrorBoundary what="Recruitment">
      <ServerScreen title="Recruitment" needs={['recruitment.view']} connected={book.server} server={<ServerHiring />} seed={seed} />
    </ErrorBoundary>
  )
}
