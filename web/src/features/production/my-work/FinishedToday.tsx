import { useStageName } from '@/domain/company/naming'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Row, Rows } from '@/shared/ui/DetailList'
import { SectionHead } from '@/shared/ui/PageHead'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { fmtHour12 } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { useCappedList } from '@/shared/hooks/useCappedList'

export function FinishedToday({ finished, done }: { finished: DayLoad['items']; done: number }) {
  const stageName = useStageName()
  const list = useCappedList(finished, { cap: 8, keyOf: (i) => `${i.o.id}-${i.stage}` })
  return (
    <>
      <SectionHead id="mwDone">Finished today — {done}</SectionHead>
      <Card>
        <Rows bare>
          {list.shown.map((i, idx) => (
            <Row
              key={`${i.o.id}-${i.stage}-${idx}`}
              icon={<span className="text-ok">✓</span>}
              title={<span className="font-mono tabular-nums text-small">{i.o.id}</span>}
              detail={`${stageName(i.stage)} · ${i.o.cl} · ${i.o.pr}`}
              right={
                <span className="font-mono tabular-nums text-label">
                  {fmtHour12(i.hr)} <Zone z="ET" />
                </span>
              }
            />
          ))}
          {list.hidden ? (
            <Row
              title={<span className="text-small">and {list.hidden} more</span>}
              right={
                <Btn variant="outline" size="sm" onClick={list.showAll}>
                  Show all
                </Btn>
              }
            />
          ) : null}
        </Rows>
      </Card>
    </>
  )
}
