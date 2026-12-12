import { useMemo } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderBook } from '@/domain/orders/orderBook'
import { orderViewer, pillsFor } from '@/domain/orders/ordersFilter'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { savedViews, useTablePrefs } from '@/shared/ui/tablePrefs'
import { NEEDS, OrdersHead, SAVED } from '@/features/production/orders/OrdersHead'
import { lastOrdersView, queryOf } from '@/features/production/orders/ordersView'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { useBook } from '@/domain/clients/clientBook'
import { useUi } from '@/shared/ui/UiProvider'
import { useIntakeAddress, useIntakeCaps, useIntakeWrites } from '@/domain/intake/useIntakeServer'
import { CopyButton } from '@/shared/ui/CopyButton'
import { useInboxCount } from './inboxCount'

const mailboxAddress = (tenantName: string) => `orders@${tenantName.toLowerCase().replace(/[^a-z]/g, '')}.titlecrm.com`

export function Address() {
  const { tenant } = useSession()
  const server = useIntakeCaps().view
  const address = useIntakeAddress()
  const mailbox = server ? (address.data?.address ?? null) : mailboxAddress(tenant.name)
  if (mailbox)
    return (
      <span className="text-13">
        Forward or CC client order emails to <b className="font-medium break-words">{mailbox}</b> <CopyButton value={mailbox} what="intake address" />
      </span>
    )
  return <span className="text-13">{address.isLoading ? 'Loading the intake address.' : 'No intake address yet. Someone who manages order intake opens this page to create it.'}</span>
}

export function InboxHead() {
  const { me, can } = useSession()
  const book = useOrderBook()
  const navigate = useGo()
  useTablePrefs()
  const view = lastOrdersView()
  const pills = useMemo(() => pillsFor(orderViewer(me, true)), [me])
  const counts = useOrdersList(useMemo(() => queryOf(view, pills[0]!.key, 1, 0), [view, pills]), { queue: true, grows: false, filtered: false }).counts
  const tabs = pills.map((p) => ({ ...p, count: counts?.view[p.key] ?? 0 }))
  const saved = savedViews(me.id)
  const count = useInboxCount()
  const server = useIntakeCaps().view
  const { caps } = useBook()
  const { toast } = useUi()
  const writes = useIntakeWrites()
  const paused = useIntakeAddress().data?.automatic_paused ?? false
  const pause = async () => {
    const out = await writes.pause(!paused)
    toast(out.error ? { title: 'Not changed', text: out.error, tone: 'warn' } : { title: paused ? 'Automatic orders resumed' : 'Automatic orders paused' })
  }
  return (
    <OrdersHead
      views={[...tabs, ...saved.map((v) => ({ key: `${SAVED}${v.name}`, label: v.name }))]}
      active="inbox"
      needs={NEEDS}
      onPick={(key) => {
        const s = saved.find((v) => `${SAVED}${v.name}` === key)
        if (key !== 'inbox') navigate({ to: '/orders', search: s ? s.search : { ...view, pill: key === pills[0]?.key ? undefined : key, p: undefined } })
      }}
      sub="Manage, track and update title search orders."
      inbox={count}
      more={[
        ...(server
          ? [{ label: paused ? 'Resume automatic orders' : 'Pause automatic orders', refused: caps.manageClients ? null : 'Pausing needs permission to manage clients.', onSelect: () => void pause() }]
          : []),
        {
          label: 'Mailbox settings',
          refused: can('config') ? null : 'Mailbox settings are for people who can change company settings. Ask a company admin for access.',
          onSelect: () => navigate({ to: '/settings/$section', params: { section: 'integrations' } }),
        },
      ]}
      actions={can('all') && (!book.server || book.caps.create) ? <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ New order</Btn> : undefined}
    />
  )
}
