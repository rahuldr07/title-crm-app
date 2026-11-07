import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Glyph } from '@/shared/ui/IntentIcon'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import type { Assignments } from '@/data/types'
import { whoName } from '@/domain/people/roster'
import { ratingComplete, type QcField, type StageRating } from '@/domain/orders/orders'
import { QC_CRITERIA, QC_SCALE } from '@/domain/quality/quality'
import { ratingChip } from './ratingChip'
import { Inline } from '@/shared/ui/Layout'
import { blockedBy } from '@/shared/lib/buttonProps'

interface Props {
  assign: Assignments
  worked: readonly string[]
  rated: boolean
  required: boolean
  unrated: readonly string[]
  rateable: readonly string[]
  whyNot: Readonly<Record<string, string>>
  stored: Record<string, StageRating>
  scoring: Record<string, StageRating>
  mayQc: boolean
  onScore: (stage: string, field: QcField, v: number) => void
  onComment: (stage: string, text: string) => void
  onSave: () => void
  onDefect: () => void
  onGoToAssignment: () => void
}

export function OrderQualityTab({
  assign,
  worked,
  rated,
  required,
  unrated,
  rateable,
  whyNot,
  stored,
  scoring,
  mayQc,
  onScore,
  onComment,
  onSave,
  onDefect,
  onGoToAssignment,
}: Props) {
  const stageName = useStageName()
  const started = rateable.filter((s) => scoring[s])
  const ready = started.length > 0 && started.every((s) => ratingComplete(scoring[s]))
  const checked = worked.map((s) => stageName(s)).join(' and ')
  return (
    <>
      {worked.length && !rated && required ? (
        <Banner tone="warning" title="A rating is required before this order can be marked Sent">
          {`${checked} ${worked.length === 1 ? 'needs a score' : 'each need a score'}. An unrated stage blocks delivery.`}
        </Banner>
      ) : null}

      <Card>
        <CardHead title="Rate the people on this order" />
        {worked.length ? (
          <List bare>
            {worked.map((s) => (
              <ListItem
                key={s}
                icon={<Avatar name={whoName(assign[s])} />}
                title={whoName(assign[s])}
                detail={stageName(s)}
                right={!unrated.includes(s) ? <Chip kind={ratingChip(stored[s]).kind}>{ratingChip(stored[s]).text}</Chip> : <Chip kind="r">Not rated</Chip>}
                below={
                  !unrated.includes(s) ? (
                    stored[s]?.comment ? (
                      <small>{stored[s].comment}</small>
                    ) : null
                  ) : !rateable.includes(s) ? (
                    <small>{whyNot[s]}</small>
                  ) : (
                    <Fields style={{ gap: 11, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 9rem), 1fr))' }}>
                      {QC_CRITERIA.map(([name, field]) => (
                        <Field key={name} label={name}>
                          <Select
                            field
                            label={`${name} for ${whoName(assign[s])}`}
                            value={String(scoring[s]?.scores[field] ?? '')}
                            onChange={(v) => onScore(s, field, Number(v))}
                            options={[['', '— score —'], ...QC_SCALE.map(([n, label]) => [String(n), `${n} · ${label}`] as const)]}
                          />
                        </Field>
                      ))}
                      <Field label="Comment" wide>
                        <Input
                          field
                          label={`Comment for ${whoName(assign[s])}`}
                          placeholder="What specifically — field, page, what was wrong"
                          value={scoring[s]?.comment ?? ''}
                          onChange={(e) => onComment(s, e.target.value)}
                        />
                      </Field>
                    </Fields>
                  )
                }
              />
            ))}
          </List>
        ) : (
          <Empty
            icon={
              <Glyph>
                <circle cx="8" cy="5.5" r="2.5" />
                <path d="M3 13.5c.8-2.5 2.7-3.8 5-3.8s4.2 1.3 5 3.8" />
              </Glyph>
            }
            action={
              <Btn variant="outline" size="sm" onClick={onGoToAssignment}>
                Go to assignment
              </Btn>
            }
          >
            Nobody is assigned yet, so there is nothing to rate.
          </Empty>
        )}

        {rateable.length ? (
          <Inline className="border-t border-t-border p-4" wrap gap={9} align={false}>
            <Btn
              {...blockedBy(!mayQc && 'Entering ratings needs permission to enter QC ratings. Ask a company admin for access.', !ready && 'Score every criterion for each person you are rating first.')}
              onClick={onSave}
            >
              Save ratings
            </Btn>
            <Btn variant="outline" onClick={onDefect}>
              Log a defect instead
            </Btn>
          </Inline>
        ) : null}
      </Card>
    </>
  )
}
