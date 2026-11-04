import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Btn, LinkButton, Pill } from '@/shared/ui/Button'
import { Tabs } from '@/shared/ui/Tabs'
import { HiringBoard } from './HiringBoard'
import { HANDLED, type MoveResult } from '@/shared/lib/kanban'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useGo } from '@/shared/hooks/useGo'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { HIRESTAGES } from '@/data/hrms'
import { fmtDate } from '@/shared/lib/format'
import { OpeningForm } from '@/features/hrms/recruitment/forms/OpeningForm'
import { addOpening, joinCandidate, joinDraft, moveCandidate, nextStage, useBoard } from './hiring'
import type { Candidate, Opening } from '@/data/types'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useHiringBook } from '@/domain/recruitment/hiringBook'
import { ServerHiring } from './server/ServerHiring'
import { FilterBar } from '@/shared/ui/FilterBar'

const cueOf = (c: Candidate) => (c.staff ? 'Open staff record' : c.stage === 'Verification' ? 'Mark joined' : nextStage(c.stage) ? `Move to ${nextStage(c.stage)}` : null)

const dupesOf = (list: readonly Candidate[]) => {
  const n = new Map<string, number>()
  list.forEach((c) => n.set(c.n.trim().toLowerCase(), (n.get(c.n.trim().toLowerCase()) ?? 0) + 1))
  return (c: Candidate) => n.get(c.n.trim().toLowerCase()) ?? 1
}

function Recruitment() {
  const stageName = useStageName()
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const { editStaff } = useStaffEditor()
  const { candidates, openings } = useBoard()
  const { job = 'all' } = useSearch({ from: '/hiring' })
  const setJob = (j: string) => navigate({ to: '/hiring', search: j === 'all' ? {} : { job: j }, replace: true })

  const active = job === 'all' || openings.some((o) => o.id === job) ? job : 'all'
  const shown = candidates.filter((c) => active === 'all' || c.job === active)
  const seats = openings.reduce((a, o) => a + o.n, 0)

  const [tab, setTabView] = useState<'Pipeline' | 'Open positions'>('Pipeline')
  const timesOf = dupesOf(candidates)

  const canMove = (c: Candidate, to: string): string | null => {
    if (c.staff) return `${c.n} has joined and is on the staff roster.`
    const next = nextStage(c.stage)
    return to === next ? null : `Candidates move one stage at a time — ${c.n} is at ${c.stage}${next ? `, so the next stage is ${next}` : ''}.`
  }

  const onMove = (c: Candidate, to: string): MoveResult => {
    if (to === 'Joined') {
      editStaff(undefined, joinDraft(c, openings), (person) => joinCandidate(me, c.id, person))
      return HANDLED
    }
    return moveCandidate(me, c.id)
  }

  const pillLabel = (o: Opening) =>
    openings.filter((x) => x.dep === o.dep).length > 1 ? o.title : stageName(o.dep)

  const openCandidate = (c: Candidate) => {
    if (c.staff) return navigate({ to: '/staff/$personId', params: { personId: c.staff } })
    if (c.stage === 'Verification') return editStaff(undefined, joinDraft(c, openings), (person) => joinCandidate(me, c.id, person))
    const next = nextStage(c.stage)
    if (!next) return toast({ tone: 'info', title: 'Already joined', rec: c.n })

    ask({
      intent: 'check',
      title: `Move ${c.n} to ${next}?`,
      body: `${c.n} · ${c.exp} year${c.exp === 1 ? '' : 's'} · from ${c.src}${c.note ? ` · ${c.note}` : ''}`,
      confirm: `Move to ${next}`,
      cancel: 'Cancel',
      onConfirm: () => {
        const refused = moveCandidate(me, c.id)
        if (refused) throw new Refusal(refused)
        toast({ title: 'Moved on', rec: c.n, text: `To ${next}.` })
      },
    })
  }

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

  return (
    <>
      <PageHead
        title="Recruitment"
        sub={`${seats} position${seats === 1 ? '' : 's'} open across ${openings.length} role${
          openings.length === 1 ? '' : 's'
        } · ${shown.length} ${shown.length === 1 ? 'person' : 'people'} in the pipeline`}
        actions={<Btn onClick={raise}>＋ New opening</Btn>}
      />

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
            title={`${o.title} — ${stageName(o.dep)}`}
          >
            {pillLabel(o)}
          </Pill>
        ))}
      </>} />

      <Tabs tabs={[['Pipeline', shown.length || null], ['Open positions', openings.length || null]]} value={tab} onChange={setTabView}>
      {tab === 'Pipeline' ? (
        shown.length ? (
          <HiringBoard
            label="Candidates by stage"
            columns={HIRESTAGES.map((st) => ({ key: st, label: st, empty: st === 'Applied' ? 'Nobody new.' : `Nobody at ${st}. Drag a card here from the stage before.` }))}
            items={shown}
            idOf={(c) => c.id}
            columnOf={(c) => c.stage}
            nameOf={(c) => c.n}
            canMove={canMove}
            onMove={onMove}
            renderCard={(c) => {
              const cue = cueOf(c)
              const times = timesOf(c)
              return (
                <>
                  <b className="text-13">{c.n}</b>
                  <span className="text-13">
                    {c.exp} yr{c.exp === 1 ? '' : 's'} · {c.src}
                  </span>
                  {c.note ? <span className="text-13">{c.note}</span> : null}
                  {times > 1 ? <span className="text-13 text-warning-strong">Possible duplicate · {times} under this name</span> : null}
                  {cue ? (
                    <LinkButton className="justify-start text-left" label={`${c.n}, ${c.exp} yr${c.exp === 1 ? '' : 's'} · ${c.src}${c.note ? ` — ${c.note}` : ''} · ${cue}`} onClick={() => openCandidate(c)}>
                      {cue}
                    </LinkButton>
                  ) : null}
                </>
              )
            }}
          />
        ) : (
          <Card padded>
            <Note size="body" margin={0}>
              Nobody has applied yet.
            </Note>
          </Card>
        )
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
              icon={<span className="font-bold text-primary text-13 whitespace-nowrap">{o.n} seat{o.n === 1 ? '' : 's'}</span>}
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
      </Tabs>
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
