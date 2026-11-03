import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { BarRow } from '@/shared/ui/Bar'
import { Note } from '@/shared/ui/Layout'
import { STAGE_LABEL, type WireCapacity, type WireStageCode } from '@/domain/assignment/assignment.api'

export function ServerCapacity({ data }: { data: WireCapacity }) {
  return (
    <Card padded>
      <Label>Per person — target against the load for {data.day}</Label>
      {data.people.map((p) => (
        <BarRow
          key={p.staff_member_id}
          cols="150px 1fr 150px"
          padding="7px 0"
          labelClass=""
          label={
            <>
              {p.name} {p.available ? null : <Chip kind="d">Unavailable</Chip>}
            </>
          }
          value={p.load}
          max={Math.max(p.target, 1)}
          tone={p.room <= 0 ? 'bad' : undefined}
          title={`${p.load} of ${p.target}, room for ${Math.max(0, p.room)}`}
          rightClass={`font-mono tabular-nums ${p.room <= 0 ? 'text-destructive-strong' : 'tf-muted'}`}
          right={`${p.load} / ${p.target} · room ${Math.max(0, p.room)}`}
        />
      ))}
      {data.people.length ? null : <Note>Nobody is on the assignment roster yet.</Note>}
      <Note size="label" top={10}>
        {data.people.map((p) => `${p.name}: ${p.departments.map((d) => STAGE_LABEL[d as WireStageCode] ?? d).join(', ') || 'no department'}`).join(' · ')}
      </Note>
    </Card>
  )
}
