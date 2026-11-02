import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Empty } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { DataTable } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { STAGE_LABEL, type WireCapacityRow, type WireExceptionGroup, type WireExceptionStage, type WireExceptions } from '@/domain/assignment/assignment.api'
import { useAssignmentWrites } from '@/domain/assignment/useAssignmentServer'
import { suggestionsFor } from '@/domain/assignment/suggestions'

function Override({ detail, onGo, onCancel }: { detail: string; onGo: (reason: string) => void; onCancel: () => void }) {
  const [why, setWhy] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (why.trim()) onGo(why.trim())
      }}
    >
      <Note plain size="body">
        {detail}
      </Note>
      <Textarea label="Why this person takes the stage" value={why} onChange={(e) => setWhy(e.target.value)} />
      <div className="flex justify-end gap-2 pt-3">
        <Btn variant="outline" onClick={onCancel}>
          Pick someone else
        </Btn>
        <Btn submit disabled={!why.trim()} why="Give a reason first.">
          Place anyway
        </Btn>
      </div>
    </form>
  )
}

function Group({ group, people }: { group: WireExceptionGroup; people: readonly WireCapacityRow[] }) {
  const { toast, openModal, closeModal } = useUi()
  const writes = useAssignmentWrites()

  const place = async (s: WireExceptionStage, staffId: string, confirm: string[] = [], reason?: string): Promise<void> => {
    const out = await writes.assign(s.order_id, s.stage, {
      staff_member_id: staffId,
      ...(confirm.length ? { confirm, override_reason: reason ?? '' } : {}),
    })
    if (out.confirm.length && !confirm.length) {
      openModal({
        title: 'That placement needs a reason',
        body: (
          <Override
            detail={out.error ?? ''}
            onCancel={closeModal}
            onGo={(why) => {
              closeModal()
              void place(s, staffId, [...out.confirm], why)
            }}
          />
        ),
      })
      return
    }
    toast(out.error ?? `${s.number} ${STAGE_LABEL[s.stage]} placed`)
  }

  return (
    <Card bottom={13}>
      <div className="ch">
        <h2>{group.title}</h2>
        <div className="r">
          <Chip kind="r">
            {group.count} stage{group.count === 1 ? '' : 's'}
          </Chip>
        </div>
      </div>
      <div className="cb pb-0">
        <Note bottom={13}>{group.advice}</Note>
      </div>
      <DataTable
        frame={false}
        noun="stages"
        numbered
        min={700}
        cols={[{ l: 'Order', w: 150, f: 0 }, { l: 'Stage', w: 130, f: 0 }, { l: 'Why' }, { l: 'Assign to' }]}
        rows={group.stages.map((s) => {
          const options = suggestionsFor(s.stage, people)
          return {
            id: `${s.order_id}-${s.stage}`,
            c: [
              { v: s.number, mono: true },
              { v: STAGE_LABEL[s.stage] },
              { v: s.detail, small: true },
              {
                raw: (
                  <Select<string>
                    label={`Assign ${s.number} ${STAGE_LABEL[s.stage]}`}
                    value=""
                    onChange={(v) => v && void place(s, v)}
                    options={[['', options.length ? '— choose —' : '— nobody has room —'], ...options.map((p) => [p.staff_member_id, `${p.name} · room ${Math.max(0, p.room)}`] as const)]}
                  />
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
  if (!data.groups.length) {
    return (
      <Card>
        <Empty icon="✓">No exceptions. Every stage found an owner inside the rules.</Empty>
      </Card>
    )
  }
  return (
    <>
      <Note bottom={13}>
        {data.total} stage{data.total === 1 ? '' : 's'} could not be placed for {data.day}; {data.ready} can go out now. Grouped by why, so fixing the cause clears the group.
      </Note>
      {data.groups.map((g) => (
        <Group key={g.cause} group={g} people={people} />
      ))}
    </>
  )
}
