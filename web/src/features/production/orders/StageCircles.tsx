import type { Order } from '@/data/types'
import type { WireStageCode } from '@/domain/assignment/assignment.api'
import { curIdx } from '@/domain/assignment/sla'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { useWorkflow } from '@/domain/company/workflow'
import { orderAsEdited, workingOn } from '@/domain/orders/orders'
import { seedServer, stageNameOf } from '@/domain/orders/stepView'
import { useStaff, whoName } from '@/domain/people/roster'
import { Avatar } from '@/shared/ui/Avatar'
import { useUi } from '@/shared/ui/UiProvider'
import { SeedStagePick, ServerStagePick } from './detail/StagePick'
import { useOrderFlows } from './detail/useOrderFlows'
import { useServerAssign } from './detail/useServerAssign'

const SHORT = [
  ['search', 'S'],
  ['search_qc', 'SQC'],
  ['typing', 'T'],
  ['typing_qc', 'TQC'],
  ['rts', 'RTS'],
] as const

export const StagesHead = () => (
  <span className="flex gap-0.5">
    <span className="tf-sr-only">Stages</span>
    {SHORT.map(([k, s]) => (
      <span key={k} className="w-8 text-center" aria-hidden>
        {s}
      </span>
    ))}
  </span>
)

export function StageCircles({ order }: { order: Order }) {
  const { can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const stageName = useStageName()
  const wf = useWorkflow()
  const everyone = useStaff()
  const real = order.srv
  const o = orderAsEdited(order)
  const refuse = (refused: string | null) => {
    if (refused) toast({ tone: 'warn', title: 'Not assigned', rec: order.id, text: refused })
    return !refused
  }
  const flows = useOrderFlows({ o, w: workingOn(order.id), refuse })
  const assigner = useServerAssign(real, order.id)
  const srv = real ?? seedServer({ stt: o.stt, a: o.a, was: o.was, at: curIdx(o), checkpoints: {}, name: whoName, waits: wf.statuses.map((s) => s.code) })
  const closed = !!o.done || o.stt === 'canc' || srv.code === 'canceled'
  const may = (real ? !assigner.locked : can('assign')) && !closed
  const title = (key: string) => stageName(stageNameOf(key))
  const pick = (key: string) =>
    openModal({
      title: `Who does ${title(key)} on ${order.id}`,
      body: real ? (
        <ServerStagePick stage={key as WireStageCode} label={title(key)} people={assigner.people} held={srv.stages.find((s) => s.stage === key)?.assignee ?? null} onPlace={async (id) => {
          const refused = await assigner.place(key as WireStageCode, srv.stages.find((s) => s.stage === key)?.assignee ?? null, id)
          if (!refused) closeModal()
          return refused
        }} />
      ) : (
        <SeedStagePick stage={stageNameOf(key)} assign={o.a} everyone={everyone} onPick={(id) => {
          closeModal()
          flows.setStage(stageNameOf(key), id)
        }} />
      ),
    })
  return (
    <ul className="m-0 flex list-none items-start gap-0.5 p-0" aria-label={`Stages of order ${order.id}`}>
      {srv.stages.map((s) => {
        const who = s.assigneeName ?? (s.assignee ? whoName(s.assignee) : null)
        const label = title(s.stage)
        const open = may && s.status !== 'finished'
        const said = who ? `${label}: ${who}` : `${label}: nobody yet`
        return (
          <li key={s.stage} className="flex w-8 justify-center">
            <Avatar
              small
              name={who}
              title={open ? (who ? `${who}, ${label}. Choose who does it` : `Assign ${label}, nobody yet`) : `${said}${s.status === 'finished' ? ', done' : ''}`}
              label={open ? (who ? `${who}, ${label} on ${order.id}. Choose who does it` : `Assign ${label} on ${order.id}, nobody yet`) : undefined}
              {...(open ? { onClick: () => pick(s.stage) } : {})}
              {...(s.status === 'finished' ? { style: { background: 'var(--surface2)', color: 'var(--ink2)' } } : {})}
            />
            {open ? null : <span className="tf-sr-only">{said}{s.status === 'finished' ? ', done' : ', fixed here'}</span>}
          </li>
        )
      })}
    </ul>
  )
}
