import { useStageName } from '@/domain/company/naming'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Field } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import type { Person } from '@/data/types'
import { COVSTAGES } from '@/data/org'
import type { useLevels } from '@/domain/assignment/levels'
import { covWord } from '@/domain/assignment/qualification'
import { Inline } from '@/shared/ui/Layout'

export function PersonLevelCard({
  person,
  isMe,
  levelsApi,
  onOpenLevel,
}: {
  person: Person
  isMe: boolean
  levelsApi: ReturnType<typeof useLevels>
  onOpenLevel: ((levelId: string) => void) | undefined
}) {
  const stageName = useStageName()
  const level = levelsApi.levelOf(person.id)
  const levelId = levelsApi.personLevel(person.id)
  return (
    <Card padded>
      <Label>{isMe ? 'What you can be given' : 'What they can be given'}</Label>
      <div className="mt-2.5">
        <Field
          label="Level"
          hint={`A level limits what they are given in ${COVSTAGES.map(stageName).join(' and ')}. Every other stage takes any product.`}
        >
          <Select
            field
            value={levelId ?? ''}
            disabled={!!levelsApi.readOnly}
            why={levelsApi.readOnly ?? undefined}
            onChange={(v) => levelsApi.setPersonLevel(person.id, v)}
            options={[
              ['', 'No level — takes anything'] as const,
              ...levelsApi.levels.map((l) => [l.id, `${l.n} — ${covWord(l)}`] as const),
            ]}
          />
        </Field>
      </div>
      {levelId && level ? (
        <Inline gap={8} className="mt-2.5">
          <span className="text-13">
            Shared with {Math.max(0, levelsApi.onLevel(levelId).length - 1)} other
            {levelsApi.onLevel(levelId).length - 1 === 1 ? '' : 's'} on {level.n}.
          </span>
          {onOpenLevel ? (
            <Btn variant="outline" size="sm" onClick={() => onOpenLevel(levelId)}>
              Open the level
            </Btn>
          ) : null}
        </Inline>
      ) : null}
    </Card>
  )
}
