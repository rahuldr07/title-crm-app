import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Meter } from '@/shared/ui/Bar'
import { List, ListItem } from '@/shared/ui/List'
import { Inline, Note } from '@/shared/ui/Layout'
import { onboarding } from '@/domain/people/onboarding'
import type { Person } from '@/data/types'

export function PersonOnboarding({ person, isMe, onEdit }: { person: Person; isMe: boolean; onEdit: (() => void) | undefined }) {
  const steps = onboarding(person)
  if (!steps) return null
  const done = steps.filter((s) => s.done).length
  if (done === steps.length) return null
  return (
    <Card padded top={16}>
      <Inline gap={12} className="flex-wrap justify-between">
        <Label>Joining checklist</Label>
        <span className="font-mono tabular-nums text-13">{done} of {steps.length} done</span>
      </Inline>
      <Meter value={done} max={steps.length} tone="warn" />
      <List>
        {steps.map((s) => (
          <ListItem
            key={s.k}
            icon={<Chip kind={s.done ? 'v' : 'r'}>{s.done ? 'Done' : 'To do'}</Chip>}
            title={s.label}
            detail={s.done ? undefined : s.why}
          />
        ))}
      </List>
      {onEdit ? (
        <Btn className="mt-3" onClick={onEdit}>Fill in the record</Btn>
      ) : (
        <Note top={10}>{isMe ? 'A company admin fills these in. Ask them if one of yours is missing.' : 'Someone who can manage staff records fills these in.'}</Note>
      )}
    </Card>
  )
}
