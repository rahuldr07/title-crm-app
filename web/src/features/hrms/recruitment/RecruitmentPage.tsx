import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { Btn, Pill, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { Rows } from '@/shared/ui/DetailList'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { HIRESTAGES } from '@/data/hrms'
import { fmtDate } from '@/shared/lib/format'
import { OpeningForm } from '@/features/hrms/recruitment/forms/OpeningForm'
import { addOpening, joinCandidate, joinDraft, moveCandidate, nextStage, useBoard } from './hiring'
import type { Candidate, HireStage, Opening } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useHiringBook } from '@/domain/recruitment/hiringBook'
import { ServerHiring } from './server/ServerHiring'

const COLUMN_MIN = 168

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
      className="text-left rounded-md py-2 px-3 w-full"
      style={{ background: 'var(--tint)', border: '1px solid var(--hair)' }}
    >
      <div className="text-small font-[650]">{c.n}</div>
      <div className="gr text-label">
        {c.exp} yr{c.exp === 1 ? '' : 's'} · {c.src}
      </div>
      {c.note ? (
        <div className="gr text-label mt-1">
          {c.note}
        </div>
      ) : null}
      {cue ? <div className="br text-label font-[650] mt-1">{cue}</div> : null}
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
  return (
    <div className="flex-1" style={{ minWidth: COLUMN_MIN }}>
      <Inline justify="space-between" className="mb-2">
        <b className="text-small">{stage}</b>
        <span className="mono gr text-label">
          {list.length}
        </span>
      </Inline>
      <Inline align={false} gap={7} className="flex-col">
        {list.length ? (
          list
            .slice(0, SHOWN_PER_STAGE)
            .map((c) => <CandidateCard key={c.id} c={c} onOpen={onOpen} />)
        ) : (
          <div className="gr text-label py-2 px-0">
            nobody
          </div>
        )}
        {list.length > SHOWN_PER_STAGE ? (
          <div className="gr text-label">
            and {list.length - SHOWN_PER_STAGE} more
          </div>
        ) : null}
      </Inline>
    </div>
  )
}

function Recruitment() {
  const stageName = useStageName()
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const navigate = useGo()
  const { editStaff } = useStaffEditor()
  const { candidates, openings } = useBoard()
  const [job, setJob] = useState('all')

  const active = job === 'all' || openings.some((o) => o.id === job) ? job : 'all'
  const shown = candidates.filter((c) => active === 'all' || c.job === active)
  const seats = openings.reduce((a, o) => a + o.n, 0)

  const pillLabel = (o: Opening) =>
    openings.filter((x) => x.dep === o.dep).length > 1 ? o.title : stageName(o.dep)

  const openCandidate = (c: Candidate) => {
    if (c.staff) return navigate({ to: '/staff/$personId', params: { personId: c.staff } })
    if (c.stage === 'Verification') return editStaff(undefined, joinDraft(c, openings), (person) => joinCandidate(me, c.id, person))
    const next = nextStage(c.stage)
    if (!next) return toast(`${c.n} has already joined`)

    openModal({
      title: `Move ${c.n} to ${next}?`,
      body: (
        <Note plain size="body">
          {c.n} · {c.exp} year{c.exp === 1 ? '' : 's'} · from {c.src}
          {c.note ? ` · ${c.note}` : ''}
        </Note>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Cancel
          </Btn>
          <Btn
            onClick={() => {
              const refused = moveCandidate(me, c.id)
              closeModal()
              toast(refused ?? `${c.n} → ${next}`)
            }}
          >
            Move to {next}
          </Btn>
        </>
      ),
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
            toast(`${draft.title.trim()} — ${draft.n} seat${draft.n === 1 ? '' : 's'} open`)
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

      <div className="fbar" role="group" aria-label="Which role">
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
      </div>

      <SectionHead>The pipeline</SectionHead>
      <Card padded>
        {shown.length ? (
          <Inline className="xscroll max-[561px]:flex-col" gap={10} align={false}>
            {HIRESTAGES.map((st) => (
              <StageColumn
                key={st}
                stage={st}
                list={shown.filter((c) => c.stage === st)}
                onOpen={openCandidate}
              />
            ))}
          </Inline>
        ) : (
          <Note size="body" margin={0}>
            Nobody has applied to this role yet. The pipeline fills as candidates come in against
            it.
          </Note>
        )}
        <Note top={12}>
          Click anyone to move them a stage on. Marking someone joined creates their staff record,
          and their card then opens it.
        </Note>
      </Card>

      <SectionHead>Open positions</SectionHead>
      <Card>
        <Rows bare>
          {openings.map((o) => {
            const mine = candidates.filter((c) => c.job === o.id)
            const atOffer = mine.filter(
              (c) => c.stage === 'Offer' || c.stage === 'Verification',
            ).length
            return (
              <div className="rw" key={o.id}>
                <span className="br">{o.n}</span>
                <span>
                  <b>{o.title}</b>
                  <div className="sd">
                    {stageName(o.dep)} · {o.type} · opened {fmtDate(o.open)} by {o.by}
                  </div>
                  <div className="sd gr mt-1">
                    {o.why}
                  </div>
                </span>
                <span className="mono gr text-label">
                  {mine.length} in pipeline
                  <br />
                  {atOffer} at offer
                </span>
              </div>
            )
          })}
        </Rows>
      </Card>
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
