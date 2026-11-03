import { List, ListItem } from '@/shared/ui/List'
import { ISTATUS } from '@/data/business'
import { labelOf, money } from '@/shared/lib/format'
import { balance } from '@/domain/invoices/invoices'
import type { Invoice } from '@/data/types'
import { Note } from '@/shared/ui/Layout'

export function OutstandingList({ owing }: { owing: Invoice[] }) {
  return (
    <>
      {owing.length ? (
        <List>
          {owing.map((i) => (
            <ListItem
              key={i.id}
              title={`${i.cl} · ${i.m}`}
              detail={`invoiced ${money(i.amt)}${i.paid ? `, ${money(i.paid)} received` : ', nothing received'} · ${labelOf(ISTATUS, i.st)[0].toLowerCase()}`}
              right={<span className={`font-mono tabular-nums ${i.st === 'overdue' ? 'text-destructive-strong' : ''}`}>{money(balance(i))}</span>}
            />
          ))}
        </List>
      ) : (
        <Note size="body" margin={0}>
          Everything in scope has been settled.
        </Note>
      )}
      <Note top={12}>
        Follows whatever client and date filters are set above, so this total and the card always
        agree.
      </Note>
    </>
  )
}
