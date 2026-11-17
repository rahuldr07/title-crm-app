import { Fault } from '@/shared/ui/Fault'
import { assignedToast } from '@/domain/orders/assignToast'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { Empty } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { DataTable } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { STAGE_LABEL, type WireCapacityRow, type WireExceptionGroup, type WireExceptionStage, type WireExceptions } from '@/domain/assignment/assignment.api'
import { useAssignmentWrites } from '@/domain/assignment/useAssignmentServer'
import { capacityOptions } from '@/shared/ui/personOptions'

function Group({ group, people, refuse }: { group: WireExceptionGroup; people: readonly WireCapacityRow[]; refuse: (refused: string | null) => boolean }) {
  const { toast } = useUi()
  const ask = useConfirm()
  const writes = useAssignmentWrites()

  const place = async (s: WireExceptionStage, staffId: string, confirm: string[] = [], reason?: string, strict = false): Promise<void> => {
    const out = await writes.assign(s.order_id, s.stage, {
      staff_member_id: staffId,
      ...(confirm.length ? { confirm, override_reason: reason ?? '' } : {}),
    })
    if (out.confirm.length && !confirm.length) {
      ask({
        intent: 'override',
        title: 'That placement needs a reason',
        body: out.error ?? '',
        reason: { label: 'Why this person takes the stage', placeholder: 'For example: only they have worked this county this week' },
        confirm: `Give it to ${people.find((p) => p.staff_member_id === staffId)?.name ?? 'them'} anyway`,
        cancel: 'Pick someone else',
        onConfirm: (why) => place(s, staffId, [...out.confirm], why, true),
      })
      return
    }
    if (out.error) {
      if (strict) throw new Refusal(out.error)
      refuse(out.error)
      return
    }
    refuse(null)
    const name = people.find((p) => p.staff_member_id === staffId)?.name ?? 'them'
    toast(
      assignedToast(`${STAGE_LABEL[s.stage]} given to ${name}`, s.number, 'It left the exceptions.', () =>
        void writes.unassign(s.order_id, s.stage).then((u) => refuse(u.error)),
      ),
    )
  }

  return (
    <Card bottom={13}>
      <CardHead
        title={group.title}
        actions={
          <Chip kind="r">
            {group.count} stage{group.count === 1 ? '' : 's'}
          </Chip>
        }
      />
      <CardBody style={{ paddingBottom: 0 }}>
        <Note bottom={13}>{group.advice}</Note>
      </CardBody>
      <DataTable
        frame={false}
        noun="stages"
        numbered
        mobile="cards"
        min={700}
        cols={[{ l: 'Order', w: 150, f: 0 }, { l: 'Stage', w: 130, f: 0 }, { l: 'Why' }, { l: 'Assign to' }]}
        rows={group.stages.map((s) => {
          return {
            id: `${s.order_id}-${s.stage}`,
            c: [
              { v: s.number, mono: true },
              { v: STAGE_LABEL[s.stage] },
              { v: s.detail, small: true },
              {
                raw: (
                  <div className="min-w-48 max-w-72">
                    <PersonPicker
                      label={`Assign ${s.number} ${STAGE_LABEL[s.stage]}`}
                      stage={s.stage}
                      options={capacityOptions(people, s.stage)}
                      value=""
                      placeholder="Choose someone"
                      onChange={(v) => v && void place(s, v)}
                    />
                  </div>
                ),
              },
            ],
          }
        })}
        emptyText="Nothing here needs a person."
      />
    </Card>
  )
}

export function ServerExceptions({ data, people }: { data: WireExceptions; people: readonly WireCapacityRow[] }) {
  const [fault, refuse] = useRefusal()
  return (
    <>
      <Fault text={fault} />
      {data.groups.length ? (
        <>
          <Note bottom={13}>
            {data.total} stage{data.total === 1 ? '' : 's'} could not be placed for {data.day}; {data.ready} can go out now. Grouped by why, so fixing the cause clears the group.
          </Note>
          {data.groups.map((g) => (
            <Group key={g.cause} group={g} people={people} refuse={refuse} />
          ))}
        </>
      ) : (
        <Card>
          <Empty icon="✓">No exceptions. Every stage found an owner inside the rules.</Empty>
        </Card>
      )}
    </>
  )
}
