import { useState } from 'react'
import { STAGE_LABEL } from '@/domain/assignment/assignment.api'
import type { WireGiveOut } from '@/domain/assignment/giveOut.api'
import { useAssignmentWrites, useAssignmentWritesPending, useGiveOutPreview } from '@/domain/assignment/useAssignmentServer'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { istStamp } from '@/shared/lib/ist'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Branch } from '@/shared/ui/Branch'
import { Btn } from '@/shared/ui/Button'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { useUi } from '@/shared/ui/UiProvider'
import { AssignTree, TierChip, type TreePerson, type TreeStage } from '@/shared/ui/AssignTree'

const ORDER = Object.keys(STAGE_LABEL)

const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`

function treeOf(data: WireGiveOut) {
  const people = new Map<string, TreePerson>()
  const stages: TreeStage[] = []
  for (const o of data.orders)
    for (const s of o.stages) {
      if (!s.person_id) continue
      const was = people.get(s.person_id)
      people.set(s.person_id, { id: s.person_id, name: s.person_name ?? 'Someone', level: s.level_name, load: s.load ?? 0, target: s.target, adds: (was?.adds ?? 0) + 1 })
      stages.push({
        key: `${o.order_id}-${s.stage}`,
        number: o.number,
        client: o.client_name,
        product: o.product_name,
        tier: o.tier,
        deptKey: s.department_name ?? s.stage,
        dept: s.department_name ?? STAGE_LABEL[s.stage],
        deptOrder: ORDER.indexOf(s.stage),
        personId: s.person_id,
        when: <span>Checkpoint {istStamp(s.checkpoint_at)}</span>,
        reason: s.reason,
      })
    }
  const left = data.orders.flatMap((o) => o.stages.filter((s) => !s.person_id).map((s) => ({ o, s })))
  return { people, stages, left }
}

function GiveOutBody({ ids }: { ids: readonly string[] }) {
  const preview = useGiveOutPreview(ids)
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) =>
    setToggled((was) => {
      const next = new Set(was)
      if (!next.delete(key)) next.add(key)
      return next
    })
  if (preview.isPending) return <SkeletonLines lines={6} />
  if (preview.isError) return <Fault text={preview.error.message} />
  const { people, stages, left } = treeOf(preview.data)
  const skipped = preview.data.skipped
  return (
    <>
      <Note size="body" bottom={12}>
        Rush first, then priority, then standard; earliest due first within each. Nobody goes past their daily target. Nothing is saved until you press Give out.
      </Note>
      {skipped.length ? <Note bottom={12}>Already given out or closed, so left out: {skipped.join(', ')}.</Note> : null}
      <AssignTree
        label="Who would get each stage"
        stages={stages}
        people={people}
        toggled={toggled}
        onToggle={toggle}
        plain
        first={
          left.length ? (
            <Branch id="give-out-nobody" level={3} title={`Nobody can take these (${left.length})`} open={!toggled.has('nobody')} onToggle={() => toggle('nobody')}>
              {left.map(({ o, s }) => (
                <li key={`${o.order_id}-${s.stage}`} className="grid gap-0.5 py-1 text-13">
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <b className="font-semibold tabular-nums">{o.number}</b>
                    <span>
                      {STAGE_LABEL[s.stage]} · {o.client_name} · {o.product_name}
                    </span>
                    <TierChip tier={o.tier} />
                  </span>
                  {s.reason ? <span>{s.reason}</span> : null}
                  {s.advice ? <span>{s.advice}</span> : null}
                </li>
              ))}
            </Branch>
          ) : null
        }
      />
      {!stages.length && !left.length ? <Note>Nothing here is waiting any more.</Note> : null}
    </>
  )
}

function GiveOutFoot({ ids }: { ids: readonly string[] }) {
  const { closeModal, toast } = useUi()
  const preview = useGiveOutPreview(ids)
  const writes = useAssignmentWrites()
  const busy = useAssignmentWritesPending()
  const [fault, refuse] = useRefusal()
  const asked = preview.data?.orders.map((o) => o.order_id) ?? []
  const commit = async () => {
    const out = await writes.giveOut(asked)
    if (out.error || !out.value) {
      refuse(out.error ?? 'The server did not answer. Try again.')
      return
    }
    const all = out.value.orders.flatMap((o) => o.stages)
    const placed = all.filter((s) => s.person_id).length
    const skipped = out.value.skipped
    closeModal()
    toast({
      title: `${orders(out.value.orders.length)} given out`,
      text: [`${placed} ${placed === 1 ? 'stage' : 'stages'} placed.`, all.length > placed ? `${all.length - placed} went to Nobody on it.` : '', skipped.length ? `Skipped, already given out: ${skipped.join(', ')}.` : ''].filter(Boolean).join(' '),
    })
  }
  return (
    <>
      {fault ? (
        <div className="basis-full">
          <Fault text={fault} />
        </div>
      ) : null}
      <Btn variant="outline" onClick={closeModal}>
        Cancel
      </Btn>
      <Btn busy={busy} onClick={() => void commit()} {...blockedBy(preview.isPending && 'The plan is still loading.', !asked.length && 'Nothing here is waiting any more.', busy && 'A change to who has what is still being saved.')}>
        Give out {orders(asked.length)}
      </Btn>
    </>
  )
}

export function useGiveOutModal() {
  const { openModal } = useUi()
  return (ids: readonly string[]) =>
    openModal({
      title: 'Give out',
      size: 'lg',
      body: <GiveOutBody ids={ids} />,
      footer: <GiveOutFoot ids={ids} />,
    })
}
