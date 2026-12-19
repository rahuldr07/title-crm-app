import { useRef } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { fmtDT } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { stepFocus } from '@/shared/ui/focus'
import { List, ListItem } from '@/shared/ui/List'
import { Zone } from '@/shared/ui/Zone'
import { isReturned, type NextRow } from './myWork'
import { ReturnedNote } from './ReturnedNote'
import { useVariant } from '@/shared/lib/appearance'

export function NextUp({ rows, more, checking }: { rows: readonly NextRow[]; more: number; checking: boolean }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const list = useRef<HTMLDivElement>(null)
  const step = (by: 1 | -1) => stepFocus(list.current, 'button', by)
  useShortcuts({ j: () => step(1), k: () => step(-1) })
  return (
    <Card>
      <CardHead
        title={checking ? 'To check next' : 'Next up'}
        actions={
          <>
            {reference ? null : <span className="text-13 text-ink2">in due order</span>}
            <Btn variant="ghost" size="sm" onClick={() => navigate({ to: '/orders' })}>
              All my orders
            </Btn>
          </>
        }
      />
      {rows.length ? (
        <List bare ref={list}>
          {rows.map((r) => (
            <ListItem
              key={r.id}
              wrap
              title={r.address}
              detail={r.meta}
              onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: r.id } })}
              right={
                <span className="block text-right max-[560px]:text-left">
                  <b>{r.left}</b>
                  <small>
                    {fmtDT(r.due)} <Zone z="ET" />
                  </small>
                </span>
              }
              below={isReturned(r.order) ? <ReturnedNote order={r.order} /> : undefined}
            />
          ))}
        </List>
      ) : (
        <CardBody>
          <p className="m-0 text-sm text-ink2">Nothing after this one.</p>
        </CardBody>
      )}
      {more > 0 ? (
        <CardBody>
          <p className="m-0 text-13 text-ink2">
            And {more} more, due later.
          </p>
        </CardBody>
      ) : null}
    </Card>
  )
}
