import { useMemo, useState } from 'react'
import { handleMail, useMailHandled } from '@/domain/orders/intakeMail'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Banner } from '@/shared/ui/Banner'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { MAIL_STATE } from '@/data/intake'
import { TZ, fmtDT } from '@/shared/lib/format'
import type { MailItem } from '@/data/types'
import { Inline } from '@/shared/ui/Layout'
import { useIntakeCaps } from '@/domain/intake/useIntakeServer'
import { InboxHead } from './InboxHead'
import { mailKey, waitingMail } from './inboxCount'
import { ServerInbox } from './ServerInbox'
import { ServerScreen } from '@/shared/ui/ServerScreen'

const mailboxAddress = (tenantName: string) =>
  `orders@${tenantName.toLowerCase().replace(/[^a-z]/g, '')}.titlecrm.com`

const field = (m: MailItem, key: string) => m.x.find(([k]) => k === key)?.[1]

const clientOf = (m: MailItem): string => m.f.split('·').pop()?.trim() ?? m.f

const looksLike = (m: MailItem): string | null => m.match ?? (m.st === 'dupe' ? mailKey(m) : null)

const KINDS: readonly MailItem['st'][] = ['ready', 'dupe', 'attach']

function MailPeek({ m, open, onClose, onHandle }: { m: MailItem; open: boolean; onClose: () => void; onHandle: (how: 'kept' | 'dismissed') => void }) {
  const navigate = useGo()
  const match = m.match
  return (
    <Peek
      open={open}
      onOpenChange={(to) => !to && onClose()}
      eyebrow={`Email · ${MAIL_STATE[m.st][0]}`}
      title={m.s}
      sub={`${m.f} · ${fmtDT(m.t)} ${TZ}`}
      actions={
        <>
          <Btn variant="outline" onClick={() => onHandle('dismissed')}>
            Dismiss
          </Btn>
          {m.st === 'ready' ? (
            <Btn onClick={() => navigate({ to: '/orders/new', search: { mail: field(m, 'Order no') } })}>Review &amp; create order</Btn>
          ) : m.st === 'attach' && match ? (
            <Btn variant="outline" onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: match } })}>
              Open {match}
            </Btn>
          ) : (
            <Btn variant="outline" onClick={() => onHandle('kept')}>
              Mark as duplicate
            </Btn>
          )}
        </>
      }
    >
      {m.dupe ? (
        <Banner tone="warning" margin="0 0 12px">
          {m.dupe}
        </Banner>
      ) : null}
      {m.at.length ? (
        <Inline wrap gap={8} align={false} className="mb-3">
          {m.at.map((a) => (
            <Chip key={a} plain>
              📎 {a}
            </Chip>
          ))}
        </Inline>
      ) : null}
      <KeyValues rows={m.x.map(([k, v]) => [k, v])} />
    </Peek>
  )
}

function Inbox() {
  const { tenant, can, me } = useSession()
  const navigate = useGo()
  const { toast } = useUi()
  const handled = useMailHandled()
  const [fault, refuse] = useRefusal()
  const [peek, setPeek] = useState<{ m: MailItem; open: boolean } | null>(null)
  const close = () => setPeek((p) => p && { ...p, open: false })
  const mails = useMemo(() => waitingMail(handled), [handled])

  const handle = (m: MailItem, how: 'kept' | 'dismissed') => {
    close()
    if (!refuse(handleMail(me, mailKey(m), how))) return
    toast({
      title: how === 'kept' ? 'Marked as a duplicate' : 'Dismissed',
      rec: mailKey(m),
      text: how === 'kept' ? 'No order was created.' : 'It stays in the mailbox, not in the queue.',
      action: {
        label: 'Undo',
        undo: true,
        on: () => void refuse(handleMail(me, mailKey(m), null)),
      },
    })
  }

  const rows: DataRow[] = mails.map((m) => {
    const like = looksLike(m)
    return {
      id: mailKey(m),
      k: m.st,
      onClick: () => setPeek({ m, open: true }),
      label: `email ${m.s}`,
      search: `${m.s} ${m.f}`,
      c: [
        { v: field(m, 'Property') ?? 'No address in the email', s: [`Email from ${clientOf(m)}`, field(m, 'County')].filter(Boolean).join(' · ') },
        { v: clientOf(m) },
        { raw: <Chip kind={like ? 'r' : 'b'}>{like ? `Looks like ${like}` : 'To take in'}</Chip>, sort: like ?? '' },
        { v: fmtDT(m.t), sort: +m.t },
        { v: field(m, 'Product') ?? null },
      ],
    }
  })

  return (
    <>
      <InboxHead
        count={mails.length}
        sub={mailboxAddress(tenant.name)}
        more={[
          {
            label: 'Mailbox settings',
            refused: can('config') ? null : 'Mailbox settings are for people who can change company settings. Ask a company admin for access.',
            onSelect: () => navigate({ to: '/settings/$section', params: { section: 'integrations' } }),
          },
        ]}
      />
      <Fault text={fault} />
      <DataTable
        fill
        mobile="cards"
        noun="emails"
        kind="queue"
        pills={[{ key: 'all', label: 'All', count: mails.length }, ...KINDS.map((k) => ({ key: k, label: MAIL_STATE[k][0], count: mails.filter((m) => m.st === k).length }))]}
        cols={[
          { l: 'Order', w: 220, f: 1.4, card: 'primary' },
          { l: 'Client', w: 110, card: 'secondary' },
          { l: 'Stage', w: 170, card: 'secondary' },
          { l: `Received (${TZ})`, w: 150, card: 'secondary' },
          { l: 'Product', w: 130, card: 'secondary' },
        ]}
        rows={rows}
        emptyText={mails.length ? 'Nothing of this kind.' : 'Nothing waiting. An order email shows up here on its own.'}
      />
      {peek ? <MailPeek m={peek.m} open={peek.open} onClose={close} onHandle={(how) => handle(peek.m, how)} /> : null}
    </>
  )
}

export default function InboxRoute() {
  const onServer = useIntakeCaps().view
  return (
    <RequireCap cap="all">
      <ServerScreen title="Order inbox" needs={['intake.view']} connected={onServer} server={<ServerInbox />} seed={<Inbox />} />
    </RequireCap>
  )
}
