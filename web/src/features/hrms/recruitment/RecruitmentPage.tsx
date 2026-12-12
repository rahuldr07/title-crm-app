import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Seg } from '@/shared/ui/Seg'
import { HiringBoard } from './HiringBoard'
import { PageHead } from '@/shared/ui/PageHead'
import { Empty } from '@/shared/ui/Banner'
import { DataTable } from '@/shared/ui/DataTable'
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
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useHiringBook } from '@/domain/recruitment/hiringBook'
import { ServerHiring } from './server/ServerHiring'
import { HIRING_TABS, MAIN_TAB_NAME, hiringSearch, hiringTab, type HiringTab } from './hiringTabs'
import { useVariant } from '@/shared/lib/appearance'

const dupesOf = (list: readonly Candidate[]) => {
  const n = new Map<string, number>()
  list.forEach((c) => n.set(c.n.trim().toLowerCase(), (n.get(c.n.trim().toLowerCase()) ?? 0) + 1))
  return (c: Candidate) => n.get(c.n.trim().toLowerCase()) ?? 1
}

const BOARD_STAGES = HIRESTAGES.filter((st) => st !== 'Joined')
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function Recruitment() {
  const reference = useVariant() === 'reference'
  const stageName = useStageName()
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const navigate = useGo()
  const { candidates, openings, moved } = useBoard()
  const search = useSearch({ from: '/hiring' })
  const tab = hiringTab(search.tab)
  const job = search.job ?? 'all'
  const active = job === 'all' || openings.some((o) => o.id === job) ? job : 'all'
  const show = (t: HiringTab, j = active) => navigate({ to: '/hiring', search: hiringSearch(t, j), replace: true })
  const [peek, setPeek] = useState<string | null>(null)

  const live = candidates.filter((c) => !c.staff && !c.out)
  const shown = live.filter((c) => active === 'all' || c.job === active)
  const closed = candidates.filter((c) => c.staff || c.out)
  const seats = openings.reduce((a, o) => a + freeSeats(o, candidates), 0)
  const timesOf = dupesOf(candidates)
  const titleOf = (id: string) => openings.find((o) => o.id === id)?.title ?? 'Opening closed'

  const onMove = (c: Candidate, to: string) => (to === prevStage(c.stage) ? moveBack(me, c.id) : moveCandidate(me, c.id))

  const segLabel = (o: Opening) => (openings.filter((x) => x.dep === o.dep).length > 1 ? o.title : stageName(o.dep))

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
            toast({ title: 'Opening raised', rec: draft.title.trim(), text: `${plural(draft.n, 'seat')} open.` })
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
            show('Candidates')
            toast({ title: 'Candidate added', rec: draft.n.trim(), text: 'At Applied.' })
            return null
          }}
        />
      ),
    })

  const counts: Record<HiringTab, number> = { Candidates: live.length, Openings: openings.length, 'Joined and exited': closed.length }
  const opened = candidates.find((c) => c.id === peek)

  return (
    <>
      <PageHead
        title="Hiring"
        sub={reference ? `${plural(seats, 'position')} to fill` : `${plural(openings.length, 'opening')} · ${plural(seats, 'seat')} to fill · ${plural(live.length, 'candidate')}`}
        actions={
          <Btn onClick={apply} disabled={!openings.length} why="Raise an opening first; a candidate applies to one.">
            {reference ? '＋ Add a candidate' : 'Add a candidate'}
          </Btn>
        }
        more={[{ label: 'New opening', onSelect: raise }]}
        tabs={<Tabs id="hiring" tabs={HIRING_TABS.map((t): [HiringTab, number | null, string?] => { const shown = reference ? undefined : MAIN_TAB_NAME[t]; return shown ? [t, counts[t] || null, shown] : [t, counts[t] || null] })} value={tab} onChange={(t) => show(t)} />}
      />

      <TabPanel id="hiring" index={HIRING_TABS.indexOf(tab)}>
        {tab === 'Candidates' ? (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Seg
                label="Opening"
                value={active}
                onChange={(j) => show('Candidates', j)}
                options={[['all', 'All', live.length] as const, ...openings.map((o) => [o.id, segLabel(o), live.filter((c) => c.job === o.id).length] as const)]}
              />
              {active !== 'all' ? (
                <Btn variant="outline" onClick={() => show('Candidates', 'all')}>
                  Reset filters
                </Btn>
              ) : null}
            </div>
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
                renderCard={(c) => (
                  <>
                    <LinkButton className="justify-start text-left font-semibold" label={`Open ${c.n}, ${plural(c.exp, 'yr')} · ${c.src}`} onClick={() => setPeek(c.id)}>
                      {c.n}
                    </LinkButton>
                    <span className="text-13">
                      {plural(c.exp, 'yr')} · {c.src}
                    </span>
                    <span className="text-13 text-ink2">{inStage(c, moved)}</span>
                    {live.filter((x) => x.n === c.n).length > 1 ? (
                      <span>
                        <Chip kind="r">Possible duplicate</Chip>
                      </span>
                    ) : null}
                  </>
                )}
              />
            ) : (
              <Empty>{candidates.some((c) => active === 'all' || c.job === active) ? `Nobody left on the board for this opening. See ${reference ? 'Joined and exited' : 'Joined and out'}.` : 'Nobody has applied yet.'}</Empty>
            )}
          </>
        ) : tab === 'Joined and exited' ? (
          <DataTable
            noun="candidates"
            mobile="cards"
            min={760}
            emptyText="Nobody has joined or left the board yet. Open a card on the board to reject, mark withdrawn or move someone back."
            cols={[{ l: 'Candidate', f: 2 }, { l: 'Outcome' }, { l: 'Opening', f: 2 }, { l: 'What happened', f: 3 }]}
            rows={closed.map((c) => ({
              id: c.id,
              onClick: () => setPeek(c.id),
              label: `Open ${c.n}`,
              c: [
                { v: c.n, s: `${plural(c.exp, 'yr')} · ${c.src}` },
                { v: outcomeOf(c), chip: c.staff ? 'v' : c.out?.k === 'rejected' ? 'd' : 'n' },
                { v: titleOf(c.job) },
                c.out ? { v: c.out.why, s: `Left at ${c.stage} · ${c.out.by}, ${fmtDate(c.out.at)}` } : { v: 'Joined the staff' },
              ],
            }))}
          />
        ) : (
          <>
          <Kpis label="Openings in figures">
            <Kpi title="Openings" value={openings.length} detail="raised and still open" />
            <Kpi title="Positions to fill" value={seats} detail={`across ${plural(openings.length, 'opening')}`} />
            <Kpi title="On the board" value={live.length} detail="candidates in progress" />
            <Kpi title="At offer" tone={reference ? 'ok' : undefined} value={live.filter((c) => c.stage === 'Offer' || c.stage === 'Verification').length} detail="offer or verification" />
          </Kpis>
          <div className="my-3 flex justify-end">
            <Btn variant="outline" onClick={() => show('Candidates')}>
              Review candidates
            </Btn>
          </div>
          <DataTable
            noun="openings"
            mobile="cards"
            min={reference ? 760 : 860}
            emptyText="No opening is raised yet. Use New opening in the ⋯ menu to start one."
            cols={[{ l: 'Opening', f: 2 }, { l: 'Filled', card: 'secondary' }, { l: 'On the board', num: true }, { l: 'At offer', num: true }, { l: 'Opened', card: 'secondary' }, { l: 'Why', f: 3, card: 'secondary' }]}
            rows={openings.map((o) => {
              const mine = live.filter((c) => c.job === o.id)
              const filled = o.n - freeSeats(o, candidates)
              return {
                id: o.id,
                onClick: () => show('Candidates', o.id),
                label: `Show the candidates for ${o.title}`,
                c: [
                  { v: o.title, s: `${stageName(o.dep)} · ${o.type}` },
                  { v: `${filled} of ${o.n}`, sort: filled },
                  { v: mine.length },
                  { v: mine.filter((c) => c.stage === 'Offer' || c.stage === 'Verification').length },
                  { v: fmtDate(o.open), s: o.by, sort: o.open.getTime() },
                  { v: o.why },
                ],
              }
            })}
          />
          </>
        )}
      </TabPanel>
      {opened ? <CandidatePanel c={opened} times={timesOf(opened)} onClose={() => setPeek(null)} /> : null}
    </>
  )
}

export default function RecruitmentRoute() {
  const book = useHiringBook()
  const seed = (
    <RequireCap cap="people">
      <ErrorBoundary what="Hiring">
        <Recruitment />
      </ErrorBoundary>
    </RequireCap>
  )
  return (
    <ErrorBoundary what="Hiring">
      <ServerScreen title="Hiring" needs={['recruitment.view']} connected={book.server} server={<ServerHiring />} seed={seed} />
    </ErrorBoundary>
  )
}
