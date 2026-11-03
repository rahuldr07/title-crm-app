import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Btn, Pill, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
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
import type { Candidate, HireStage, Opening } from '@/data/types'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useHiringBook } from '@/domain/recruitment/hiringBook'
import { ServerHiring } from './server/ServerHiring'
import { FilterBar } from '@/shared/ui/FilterBar'

const SHOWN_PER_STAGE = 5

const cueOf = (c: Candidate) => (c.staff ? 'Open staff record' : c.stage === 'Verification' ? 'Mark joined' : null)

function CandidateCard({ c, onOpen }: { c: Candidate; onOpen: (c: Candidate) => void }) {
  const cue = cueOf(c)
  const details = `${c.n}, ${c.exp} yr${c.exp === 1 ? '' : 's'} · ${c.src}${c.note ? ` — ${c.note}` : ''}`
  return (
    <Press
      onClick={() => onOpen(c)}
      label={cue ? `${details} · ${cue}` : details}
      title={cue ? `${cue} — ${c.n}` : `Move ${c.n} on`}
      className="tf-board__card text-left w-full"
    >
      <b className="text-small">{c.n}</b>
      <span className="tf-muted text-label">
        {c.exp} yr{c.exp === 1 ? '' : 's'} · {c.src}
      </span>
      {c.note ? <span className="tf-muted text-label">{c.note}</span> : null}
      {cue ? <span className="text-brand text-label font-semibold">{cue}</span> : null}
    </Press>
  )
}

function StageColumn({
  stage,
  list,
  onOpen,
}: {
  stage: HireStage
  list: Candidate[]
  onOpen: (c: Candidate) => void
}) {
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, SHOWN_PER_STAGE)
  return (
    <section className="tf-board__col" aria-label={`${stage}, ${list.length}`}>
      <h3 className="tf-board__head text-small">
        {stage}
        <span className="font-mono tabular-nums tf-muted text-label">{list.length}</span>
      </h3>
      {shown.length ? shown.map((c) => <CandidateCard key={c.id} c={c} onOpen={onOpen} />) : <span className="tf-muted text-label">nobody</span>}
      {list.length > shown.length ? (
        <Btn variant="outline" size="sm" onClick={() => setAll(true)}>
          Show all {list.length}
        </Btn>
      ) : null}
    </section>
  )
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

      <SectionHead>The pipeline</SectionHead>
      {shown.length ? (
        <div className="tf-board tf-board--stack" role="region" aria-label="Candidates by stage" tabIndex={0}>
          {HIRESTAGES.map((st) => (
            <StageColumn key={st} stage={st} list={shown.filter((c) => c.stage === st)} onOpen={openCandidate} />
          ))}
        </div>
      ) : (
        <Card padded>
          <Note size="body" margin={0}>
            Nobody has applied to this role yet. The pipeline fills as candidates come in against it.
          </Note>
        </Card>
      )}
      <Note top={12}>
        Click anyone to move them a stage on. Marking someone joined creates their staff record,
        and their card then opens it.
      </Note>

      <SectionHead>Open positions</SectionHead>
      <List>
        {openings.map((o) => {
          const mine = candidates.filter((c) => c.job === o.id)
          const atOffer = mine.filter((c) => c.stage === 'Offer' || c.stage === 'Verification').length
          return (
            <ListItem
              key={o.id}
              icon={<span className="font-mono tabular-nums font-bold text-brand">{o.n}</span>}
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
                <span className="font-mono tabular-nums text-label">
                  {mine.length} in pipeline
                  <br />
                  {atOffer} at offer
                </span>
              }
            />
          )
        })}
      </List>
      <Note top={10}>
        Every opening carries why it exists. A req without a reason is how headcount grows without
        anyone deciding to grow it.
      </Note>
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
