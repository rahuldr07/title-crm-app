import { useState } from 'react'
import { PAIRS } from '@/data/org'
import type { Assignments, Person } from '@/data/types'
import type { WireCapacityRow, WireStageCode } from '@/domain/assignment/assignment.api'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { useStageName } from '@/domain/company/naming'
import { Fault } from '@/shared/ui/Fault'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { capacityOptions } from '@/shared/ui/personOptions'

export function SeedStagePick({ stage, assign, everyone, onPick }: { stage: string; assign: Assignments; everyone: readonly Person[]; onPick: (value: string) => void }) {
  const stageName = useStageName()
  const a = assign[stage]
  return (
    <PersonPicker
      label={`Assign ${stageName(stage)}`}
      stage={stage}
      people={everyone}
      value={a ?? ''}
      placeholder="Choose someone"
      {...(a ? { clear: 'Unassign' } : {})}
      note={(x) => (wouldSelfReview(assign, stage, x.id) ? `Did the ${stageName(PAIRS[stage] ?? '')}` : undefined)}
      onChange={(v) => v !== (a ?? '') && onPick(v || '__clear')}
      onOverTarget={(x) => x.id !== a && onPick(x.id)}
    />
  )
}

export function ServerStagePick({
  stage,
  label,
  people,
  held,
  onPlace,
}: {
  stage: WireStageCode
  label: string
  people: readonly WireCapacityRow[]
  held: string | null
  onPlace: (staffId: string) => Promise<string | null>
}) {
  const [fault, setFault] = useState<string | null>(null)
  const current = people.find((p) => p.account_id === held)?.staff_member_id ?? ''
  return (
    <>
      <Fault text={fault} />
      <PersonPicker
        label={`Assign ${label}`}
        stage={stage}
        options={capacityOptions(people, stage)}
        value={current}
        placeholder="Choose someone"
        onChange={(v) => v && v !== current && void onPlace(v).then(setFault)}
      />
    </>
  )
}
