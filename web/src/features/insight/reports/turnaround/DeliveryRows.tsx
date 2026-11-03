import { useStageName } from '@/domain/company/naming'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { hh } from '@/domain/assignment/sla'
import type { DeliveryLine } from './deliveryStats'
import { fmtDate } from '@/shared/lib/format'

export function DeliveryRows({ lines, emptyText }: { lines: DeliveryLine[]; emptyText: string }) {
  const stageName = useStageName()
  return (
    <DataTable
      noun="deliveries"
      min={940}
      cols={[
        { l: '#', w: 40, f: 0, sort: false },
        { l: 'Delivered', w: 105, f: 0 },
        { l: 'Order', w: 150, f: 0 },
        { l: 'Client', w: 130, f: 0 },
        { l: 'Promise', w: 110, f: 0 },
        { l: 'Took', w: 105, f: 0 },
        { l: 'Outcome', w: 110, f: 0 },
        { l: 'Where the time went' },
      ]}
      rows={lines.map(({ x, over }, xi) => {
        const [top] = over
        return {
          id: x.id,
          c: [
            { v: xi + 1, mono: true, tone: 'gr' },
            { v: fmtDate(x.d), mono: true, sort: +x.d },
            { v: x.id, mono: true, s: x.pr },
            { v: x.cl, small: true },
            { v: `${x.slaH}h`, mono: true, sort: x.slaH },
            { v: hh(x.hrs), mono: true, tone: x.late ? 'bad' : 'ok', sort: x.hrs },
            {
              raw: x.late ? <Chip kind="d">+{hh(x.hrs - x.slaH)}</Chip> : <Chip kind="v">{hh(x.slaH - x.hrs)} spare</Chip>,
              sort: x.hrs - x.slaH,
            },
            {
              raw: top ? (
                <div className="text-small">
                  <b>{stageName(top.st)}</b> {hh(top.h)} against {hh(top.c)}
                  {over.length > 1 ? <span className="text-muted-foreground"> +{over.length - 1} more over</span> : null}
                </div>
              ) : (
                <div className="text-muted-foreground text-small">every department inside its budget</div>
              ),
              sort: top ? top.h - top.c : 0,
            },
          ],
        }
      })}
      emptyText={emptyText}
    />
  )
}
