import type { ReactNode } from 'react'
import type { Order } from '@/data/types'
import { deliveryOf, dueMeta, standingOf } from '@/domain/orders/orderState'
import { fmtDT, TZ } from '@/shared/lib/format'
import { LinkButton } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { LateChip, Status } from '@/shared/ui/Chip'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { ProductCode } from '@/features/production/orders/ProductCode'

export function OrderSummary({ o, place, who, onEdit }: { o: Order; place: string; who: string; onEdit: (() => void) | null }) {
  const due = dueMeta(o.due, deliveryOf(o), standingOf(o))
  const rows: [string, ReactNode][] = [
    ['Order number', <b key="id" className="font-semibold tabular-nums">{o.id}</b>],
    ['Client / product', <span key="cl">{o.cl} · <ProductCode code={o.pr} /></span>],
    ['Property', o.prop || 'No address on file'],
    ['County / state', place],
    ['Stage', <Status key="st" code={o.stt} />],
    ['Assigned to', who || '—'],
    ['Due status', due.late && due.tone === 'late' ? <LateChip key="due" for={due.late} /> : due.rel || '—'],
    [`Due (${TZ})`, fmtDT(o.due)],
  ]
  return (
    <Card id="summary">
      <CardHead title={`Order ${o.id}`} actions={onEdit ? <LinkButton onClick={onEdit}>Edit / assign ↓</LinkButton> : null} />
      <MatrixTable label={`Order ${o.id} details`} min={0}>
        <thead>
          <tr>
            <Th>Field</Th>
            <Th>Value</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="w-48 text-ink2">{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </MatrixTable>
    </Card>
  )
}
