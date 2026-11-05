import { useStageName } from '@/domain/company/naming'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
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
      <SectionHead id="mwDone">Finished today: {done}</SectionHead>
      <Card className="max-w-3xl">
        <List bare>
          {list.shown.map((i, idx) => (
            <ListItem
              key={`${i.o.id}-${i.stage}-${idx}`}
              icon={<span className="text-success-strong">✓</span>}
              title={
                <span className="text-13 font-normal">
                  <span className="font-mono font-semibold tabular-nums">{i.o.id}</span> · {stageName(i.stage)} · {i.o.cl} · {i.o.pr}
                </span>
              }
              right={
                <span className="font-mono tabular-nums text-13">
                  {fmtHour12(i.hr)} <Zone z="ET" />
                </span>
              }
            />
          ))}
          {list.hidden ? (
            <ListItem
              title={<span className="text-13">and {list.hidden} more</span>}
              right={
                <Btn variant="outline" size="sm" onClick={list.showAll}>
                  Show all
                </Btn>
              }
            />
          ) : null}
        </List>
      </Card>
    </>
  )
}
