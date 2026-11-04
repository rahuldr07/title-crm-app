import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { List } from '@/shared/ui/List'
import { Inline } from '@/shared/ui/Layout'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { accountName } from '@/domain/people/accountName'
import { useStaff } from '@/domain/people/roster'
import { QC_CRITERIA, QC_SCALE, scoreBand } from '@/domain/quality/quality'
import {
  EMPTY_DRAFT,
  RATED_STAGES,
  STAGE_TITLE,
  defectLine,
  draftBody,
  draftFrom,
  draftProblem,
  isDefectDraft,
  rateChance,
  type Draft,
} from '@/domain/quality/quality.map'
import type { RatedStage, WireRating } from '@/domain/quality/quality.api'
import { useOrderRatings, useQualityCaps, useQualitySettings, useRateOrder, useRatingWritesPending } from '@/domain/quality/useQualityServer'
import type { ServerOrder } from '@/data/types'

const FIELDS = ['accuracy', 'completeness', 'format'] as const


function Scores({ draft, set, label }: { draft: Draft; set: (next: Draft) => void; label: string }) {
  return (
    <Fields style={{ gap: 11 }}>
      {QC_CRITERIA.map(([name, , question], i) => {
        const key = FIELDS[i] ?? 'accuracy'
        return (
          <Field key={name} label={name} hint={question}>
            <Select
              field
              label={`${name} for ${label}`}
              value={draft[key]}
              onChange={(v) => set({ ...draft, [key]: v })}
              options={[['', '— score —'], ...QC_SCALE.map(([n, text]) => [String(n), `${n} · ${text}`] as const)]}
            />
          </Field>
        )
      })}
      <Field label="Comment" wide>
        <Input field label={`Comment for ${label}`} placeholder="What specifically — field, page, what was wrong" value={draft.note} onChange={(e) => set({ ...draft, note: e.target.value })} />
      </Field>
    </Fields>
  )
}

function StageRow({ srv, order, stage, rating, defectAt }: { srv: ServerOrder; order: string; stage: RatedStage; rating: WireRating | undefined; defectAt: number }) {
  const { account } = useSession()
  const caps = useQualityCaps()
  const rate = useRateOrder()
  const pending = useRatingWritesPending()
  const { toast } = useUi()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [fault, setFault] = useState<string | null>(null)
  const me = account?.account_id
  const staff = useStaff()
  const who = (id: string, mine: string | undefined) => (id === mine ? 'you' : accountName(id, staff, { accountId: mine, name: account?.name }, 'a teammate'))
  const chance = rateChance(srv, stage, me ?? null, caps.rate)
  const title = STAGE_TITLE[stage] ?? stage
  const person = chance.ratedId ?? rating?.rated_id ?? null
  const band = rating ? scoreBand(Number(rating.overall)) : null
  const off = !caps.rate && !caps.rateOwn ? 'Your account cannot enter ratings. Ask a company admin for permission to rate the stages you check.' : chance.ok ? null : chance.why

  const submit = async () => {
    const problem = draftProblem(draft)
    if (problem) return setFault(problem)
    setFault(null)
    const failed = await rate(srv.uuid, draftBody(stage, draft))
    if (failed) return setFault(failed)
    setEditing(false)
    toast({ title: rating ? `${title} rating updated` : `${title} rated`, rec: order })
  }

  const open = () => {
    setDraft(rating ? draftFrom(rating) : EMPTY_DRAFT)
    setFault(null)
    setEditing(true)
  }

  return (
    <div className="grid-cols-[1fr] gap-3">
      <Inline wrap gap={11}>
        <span>
          <b>{person ? who(person, me) : 'Nobody has finished it yet'}</b>
          <small>{title}</small>
        </span>
        <span className="ml-auto">
          {rating && band ? (
            <Chip kind={rating.defect ? 'd' : band.chip}>
              {rating.overall} · {rating.defect ? 'Defect' : band.label}
            </Chip>
          ) : (
            <Chip kind="r">Not rated</Chip>
          )}
        </span>
      </Inline>
      {rating ? (
        <small>
          Accuracy {rating.accuracy} · Completeness {rating.completeness} · Formatting {rating.format}
          {rating.lowest_criterion ? ` · lowest: ${rating.lowest_criterion}` : ''}. Rated by {who(rating.rater_id, me)}
          {rating.revision > 1 ? `, revised ${rating.revision - 1} time${rating.revision === 2 ? '' : 's'}` : ''}.
          {rating.note ? <span className="block">{rating.note}</span> : null}
        </small>
      ) : null}
      {!editing && off && !rating ? <small>{off}</small> : null}
      {editing ? (
        <>
          {fault ? (
            <div role="alert">
              <Banner tone="danger" margin="0 0 8px">
                {fault}
              </Banner>
            </div>
          ) : null}
          <Scores draft={draft} set={setDraft} label={person ? who(person, me) : title} />
          <small>{isDefectDraft(draft, defectAt) ? `This will count as a defect. ${defectLine(defectAt)}` : defectLine(defectAt)}</small>
          <Inline gap={9}>
            <Btn busy={pending} onClick={() => void submit()}>
              {rating ? 'Save the new rating' : 'Save rating'}
            </Btn>
            <Btn variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Btn>
          </Inline>
        </>
      ) : !off ? (
        <Inline gap={9}>
          <Btn variant={rating ? 'outline' : 'primary'} size={rating ? 'sm' : undefined} onClick={open}>
            {rating ? 'Change the rating' : `Rate ${title}`}
          </Btn>
        </Inline>
      ) : rating ? (
        <small>{off}</small>
      ) : null}
      {rating && rating.revisions.length ? (
        <small>Earlier: {rating.revisions.map((r) => `${r.overall} by ${who(r.rater_id, me)}`).join(' · ')}</small>
      ) : null}
    </div>
  )
}

export function ServerQualityTab({ srv, order }: { srv: ServerOrder; order: string }) {
  const ratings = useOrderRatings(srv.uuid)
  const settings = useQualitySettings()
  const unrated = RATED_STAGES.filter((s) => !ratings.data?.some((r) => r.stage === s))

  return (
    <>
      <Banner tone={ratings.data && !unrated.length ? 'success' : 'warning'} title={ratings.data && !unrated.length ? 'Rated — both worked stages scored' : 'Search and Typing are scored by whoever checks them'}>
        Each worked stage is scored 1 to 5 on accuracy, completeness and formatting, by someone other than the person who did it, while its QC stage is open.{' '}
        {settings.required ? 'This company asks for a rating before an order is Sent.' : settings.required === false ? 'Ratings are not required before sending.' : ''}
        <div className="mt-1 text-13">
          Scale: {QC_SCALE.map(([n, label]) => `${n} ${label}`).join(' · ')}. <b>1 is the worst outcome, 5 the best.</b> {defectLine(settings.defectAt)}
        </div>
      </Banner>
      <Card>
        <CardHead title="Rate the people on this order" actions={<span className="tf-muted text-13">{RATED_STAGES.length} rated stages</span>} />
        {ratings.isError ? (
          <Banner tone="danger" margin="12px">
            The ratings could not be read from the server. Reload to try again.
          </Banner>
        ) : ratings.isPending ? (
          <div className="p-4 tf-muted">Loading the ratings.</div>
        ) : (
          <List bare>
            {RATED_STAGES.map((s) => (
              <StageRow key={s} srv={srv} order={order} stage={s} rating={ratings.data?.find((r) => r.stage === s)} defectAt={settings.defectAt} />
            ))}
          </List>
        )}
      </Card>
    </>
  )
}
