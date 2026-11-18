import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { applyMove, applyMoves, dropTarget, guardMove, isNoMove, keepOrder, laneHolding, lanesOf, lanesShown, outcomeOf, place, withMove, withoutMove, type BoardLane, type Lanes, type MoveResult, type Pending } from '@/shared/lib/kanban'
import { log } from '@/shared/lib/log'
import { Refusal } from '@/shared/lib/refusal'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useUi } from './UiProvider'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { Card, Lane, Strip, type KanbanColumn } from './KanbanParts'

export interface KanbanProps<T> {
  label: string
  columns: readonly KanbanColumn[]
  lanes?: readonly BoardLane[]
  items: readonly T[]
  idOf: (item: T) => string
  columnOf: (item: T) => string
  nameOf: (item: T) => string
  renderCard: (item: T) => ReactNode
  canMove?: (item: T, to: string) => string | null
  onMove: (item: T, to: string, index: number) => MoveResult<ReactNode> | Promise<MoveResult<ReactNode>>
  moved?: (item: T, to: string) => Omit<ToastSpec, 'action'>
  fill?: boolean
}

const INSTRUCTIONS = 'To pick up a card, focus its handle and press Space or Enter. Use the arrow keys to move it between columns and up or down, Space or Enter to drop it, and Escape to put it back.'

export function Kanban<T>({ label, columns, lanes: rows, items, idOf, columnOf, nameOf, renderCard, canMove, onMove, moved, fill }: KanbanProps<T>) {
  const { toast } = useUi()
  const keys = columns.map((c) => c.key).join('\n')
  const fresh = useMemo(() => lanesOf(items, keys.split('\n'), idOf, columnOf), [items, keys, idOf, columnOf])
  const [order, setOrder] = useState<Lanes | null>(null)
  const [pending, setPending] = useState<Pending>({})
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(null)
  const [hover, setHover] = useState<{ lane: string; text: string } | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ id: string; to: string; node: ReactNode } | null>(null)
  const phone = useMediaQuery('(max-width: 639px)')
  const lanes = applyMoves(keepOrder(fresh, order), Object.values(pending))
  const byId = useMemo(() => new Map(items.map((t) => [idOf(t), t])), [items, idOf])
  const answer = () => {
    if (!asking) return
    setPending((p) => withoutMove(p, asking.id))
    setAsking(null)
  }
  const lastAsk = useRef<string | null>(null)
  const askingId = asking?.id ?? null
  useEffect(() => {
    const was = lastAsk.current
    lastAsk.current = askingId
    if (askingId || !was) return
    const t = setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      document.querySelector<HTMLElement>(`.tf-board__grip[data-card="${CSS.escape(was)}"]`)?.focus()
    }, 60)
    return () => clearTimeout(t)
  }, [askingId])
  const asked = asking ? byId.get(asking.id) : undefined
  if (asking && (!asked || columnOf(asked) === asking.to)) answer()
  const labelOf = (key: string | null) => columns.find((c) => c.key === key)?.label ?? 'this column'
  const nameFor = (id: string | number) => {
    const t = byId.get(String(id))
    return t ? nameOf(t) : 'The card'
  }
  const where = (id: string | number, over: string | number | null | undefined) => {
    const move = over === null || over === undefined ? null : dropTarget(lanes, String(id), String(over))
    return move ? `${labelOf(move.to)}, ${place(move.index, (lanes[move.to]?.length ?? 0) + (laneHolding(lanes, move.id) === move.to ? 0 : 1))}` : 'no column'
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `Picked up ${nameFor(a.id)} in ${labelOf(laneHolding(lanes, String(a.id)))}.`,
    onDragOver: ({ active: a, over }) => `${nameFor(a.id)} is over ${where(a.id, over?.id)}.`,
    onDragEnd: ({ active: a, over }) => `${nameFor(a.id)} dropped in ${where(a.id, over?.id)}.`,
    onDragCancel: ({ active: a }) => `Put back. ${nameFor(a.id)} stays in ${labelOf(laneHolding(lanes, String(a.id)))}.`,
  }

  const check = (item: T, move: { id: string; to: string }) => guardMove(canMove?.(item, move.to), laneHolding(lanes, move.id) === move.to)

  const over = ({ active: a, over: o }: DragOverEvent) => {
    const item = byId.get(String(a.id))
    const move = o ? dropTarget(lanes, String(a.id), String(o.id)) : null
    const text = item && move ? check(item, move) : null
    setHover(move && text ? { lane: move.to, text } : null)
  }

  const end = async ({ active: a, over: o }: DragEndEvent) => {
    setActive(null)
    setHover(null)
    const id = String(a.id)
    const item = byId.get(id)
    const move = o ? dropTarget(lanes, id, String(o.id)) : null
    if (!item || !move || isNoMove(lanes, move)) return
    answer()
    const from = laneHolding(lanes, id) ?? columnOf(item)
    const blocked = check(item, move)
    if (blocked) return setRefused({ id, text: blocked })
    setRefused(null)
    if (from === move.to) return setOrder(applyMove(lanes, move))
    setPending((p) => withMove(p, move))
    const settle = () => setPending((p) => withoutMove(p, id))
    const settleAsk = (card: string) => () => {
      setPending((p) => withoutMove(p, card))
      setAsking((a) => (a?.id === card ? null : a))
    }
    const fail = (text: string) => {
      settle()
      setRefused({ id, text })
    }
    try {
      const out = outcomeOf(await onMove(item, move.to, move.index))
      if ('refused' in out) return fail(out.refused)
      if ('handled' in out) return settle()
      if ('ask' in out) return setAsking({ id, to: move.to, node: typeof out.ask === 'function' ? out.ask(settleAsk(id)) : out.ask })
      setOrder((prev) => applyMove(keepOrder(lanes, prev), move))
      settle()
      const { undo } = out
      const putBack = async () => {
        const back = outcomeOf(await undo?.())
        if ('refused' in back) setRefused({ id, text: back.refused })
      }
      if (moved) toast({ ...moved(item, move.to), ...(undo ? { action: { label: 'Undo', undo: true, on: () => void putBack() } } : {}) })
    } catch (error) {
      if (!(error instanceof Refusal)) log.error('A board move failed', error)
      fail(error instanceof Refusal ? error.message : 'That move did not go through. Try again.')
    }
  }

  const dragged = active ? byId.get(active) : undefined
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{ announcements, screenReaderInstructions: { draggable: INSTRUCTIONS } }}
      onDragStart={({ active: a }) => {
        setActive(String(a.id))
        setRefused(null)
      }}
      onDragOver={over}
      onDragEnd={(e) => void end(e)}
      onDragCancel={() => {
        setActive(null)
        setHover(null)
      }}
    >
      {lanesShown(columns, rows).map(({ lane, columns: shown }) => (
        <Strip key={lane?.key ?? ''} label={label} lane={lane} columns={shown} counts={Object.fromEntries(shown.map((c) => [c.key, (lanes[c.key] ?? []).filter((id) => id !== askingId).length + (asked && columnOf(asked) === c.key ? 1 : 0)]))} phone={phone} fill={!!fill && !rows}>
          {shown.map((c) => (
            <Lane key={c.key} column={c} under={!!lane} ids={lanes[c.key] ?? []} refused={hover?.lane === c.key ? hover.text : null}>
              {(lanes[c.key] ?? []).map((id) => {
                const item = byId.get(id)
                return item ? (
                  <Card key={id} id={id} name={nameOf(item)} refused={refused?.id === id ? refused.text : null} ask={asking?.id === id ? asking.node : null} onAskClose={answer}>
                    {renderCard(item)}
                  </Card>
                ) : null
              })}
            </Lane>
          ))}
        </Strip>
      ))}
      {createPortal(<DragOverlay>{dragged ? <div className="tf-board__card is-lifted">{renderCard(dragged)}</div> : null}</DragOverlay>, document.body)}
    </DndContext>
  )
}
