import { useProducts } from '@/domain/clients/clientBook'
import { isHeld } from '@/domain/assignment/sla'
import { orderState, standingOf } from '@/domain/orders/orderState'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { whoName } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import { Due, Status } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { StagePipeline } from '@/shared/ui/FilterBar'
import { SectionHead } from '@/shared/ui/PageHead'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import type { StageCount } from '@/domain/orders/stageCounts'
import type { Order } from '@/data/types'
import { boardOrders, boardTitle, dashRows, type Board } from './dashboard'

const EMPTY: Record<Board, string> = {
  late: 'Nothing past due — the board is clean. Pick a stage above to see what is moving through it.',
  soon: 'Nothing is due within four hours.',
  waiting: 'Nothing is waiting on anyone.',
  open: 'No open orders.',
}

export function DashboardBoard({
  orders,
  board,
  counts,
  chosen,
  onToggle,
  onClear,
}: {
  orders: readonly Order[]
  board: Board
  counts: StageCount[]
  chosen: string[]
  onToggle: (code: string) => void
  onClear: () => void
}) {
  const navigate = useGo()
  const stageName = useStageName()
  const statuses = useStatuses()
  const st = (k: string) => statusName(k, statuses)
  const products = useProducts()
  const shown = boardOrders(orders, board, chosen)
  const rows: DataRow[] = dashRows(shown, stageName).map(({ o, sent, age }) => ({
    id: o.id,
    tone: isHeld(o.stt) ? ('waiting' as const) : orderState(o) === 'late' ? ('late' as const) : undefined,
    onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } }),
    c: [
      {
        v: o.id,
        id: true,
        s: (
          <>
            {o.cl} · <abbr title={products.find((p) => p.id === o.pr)?.n ?? o.pr}>{o.pr}</abbr>
          </>
        ),
      },
      ownerOf(o)
        ? { v: whoName(ownerOf(o)), sort: whoName(ownerOf(o)) }
        : { raw: <span className="text-muted-foreground">Nobody yet</span>, sort: '~' },
      { raw: <Status code={o.stt} />, sort: st(o.stt) },
      { raw: <Due bare at={o.due} sent={sent} standing={standingOf(o)} zone="ET" />, sort: +o.due },
      {
        raw: (
          <>
            <div className="text-13">{age}</div>
            {o.flag ? <div className="text-13 text-destructive-strong">{o.flag}</div> : null}
          </>
        ),
        sort: age,
      },
    ],
  }))
  return (
    <>
      <SectionHead>{boardTitle(board, shown.length, chosen, st)}</SectionHead>
      <DataTable
        min={860}
        mobile="cards"
        paged={rows.length > 25}
        features={{ menu: false }}
        noun="orders"
        pipeline={<StagePipeline hideEmpty counts={counts} chosen={chosen} onToggle={onToggle} onClear={onClear} />}
        cols={[
          { l: 'Order', w: 130, f: 0, card: 'primary' },
          { l: 'Working on it', f: 1.4, card: 'secondary' },
          { l: 'Stage', w: 150, f: 0, card: 'secondary' },
          { l: 'Due (ET)', w: 150, f: 0, card: 'secondary' },
          { l: 'Age in stage', w: 130, f: 0, hideBelow: 'lg' },
        ]}
        rows={rows}
        {...(board === 'waiting' ? { groupBy: (r: DataRow) => st(shown.find((o) => o.id === r.id)?.stt ?? '') } : {})}
        emptyText={
          chosen.length
            ? `Nothing in ${chosen.map(st).join(', ')} on this list. Pick another stage above, or press the same stage again to clear it.`
            : EMPTY[board]
        }
      />
    </>
  )
}
