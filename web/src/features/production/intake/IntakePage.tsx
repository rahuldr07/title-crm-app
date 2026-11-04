import { useMemo, useState } from 'react'
import { QuickViews } from '@/shared/ui/QuickViews'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Empty, Banner } from '@/shared/ui/Banner'
import { KeyValues } from '@/shared/ui/DetailList'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { MAILBOX, MAIL_STATE } from '@/data/intake'
import { now } from '@/shared/lib/clock'
import { fmtDT } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import type { MailItem } from '@/data/types'
import { Inline } from '@/shared/ui/Layout'

const mailboxAddress = (tenantName: string) =>
  `orders@${tenantName.toLowerCase().replace(/[^a-z]/g, '')}.titlecrm.com`

type Handled = 'kept' | 'dismissed'

const orderNoOf = (m: MailItem): string => m.x.find(([k]) => k === 'Order no')?.[1] ?? m.s

function MailCard({ m, kept, onHandle }: { m: MailItem; kept: boolean; onHandle: (how: Handled) => void }) {
  const navigate = useGo()
  const [label, kind] = kept ? (['Kept as a duplicate', 'n'] as const) : MAIL_STATE[m.st]

  return (
    <Card bottom={13}>
      <CardHead
        title={
          <div>
            <h2 className="text-base m-0">{m.s}</h2>
            <div className="tf-muted text-13 mt-0.5">
              {m.f} · {fmtDT(m.t)} <Zone z="ET" />
            </div>
          </div>
        }
        actions={<Chip kind={kind}>{label}</Chip>}
      />

      {m.dupe ? (
        <div
          className="py-3 px-5 bg-tone-danger-soft text-13 text-destructive-strong font-medium"
          style={{ borderBottom: '1px solid color-mix(in srgb, var(--destructive-strong) 22%, transparent)' }}
        >
          ⚠ {m.dupe}
        </div>
      ) : null}

      <CardBody>
        {m.at.length ? (
          <Inline wrap gap={8} align={false} className="mb-3">
            {m.at.map((a) => (
              <Chip key={a} plain>
                📎 {a}
              </Chip>
            ))}
          </Inline>
        ) : null}

        <Label>Read from the message</Label>
        <KeyValues rows={m.x.map(([k, v]) => [k, v])} />

        <Inline wrap gap={8} align={false} className="mt-4">
          {m.st === 'ready' ? (
            <Btn
              onClick={() =>
                navigate({ to: '/orders/new', search: { mail: m.x.find(([k]) => k === 'Order no')?.[1] } })
              }
            >
              Review &amp; create order
            </Btn>
          ) : m.st === 'attach' && m.match ? (
            <Btn
              variant="outline"
              onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: m.match! } })}
            >
              Open {m.match}
            </Btn>
          ) : kept ? null : (
            <Btn variant="outline" onClick={() => onHandle('kept')}>
              Mark as duplicate
            </Btn>
          )}
          <Btn variant="outline" onClick={() => onHandle('dismissed')}>
            Dismiss
          </Btn>
        </Inline>
      </CardBody>
    </Card>
  )
}

function Intake() {
  const { tenant, can } = useSession()
  const navigate = useGo()
  const { toast } = useUi()
  const inbox = useMemo(() => MAILBOX(now()), [])
  const [handled, setHandled] = useState<Record<string, Handled>>({})
  const [kind, setKind] = useState('all')
  const waiting = inbox.filter((m) => handled[m.s] !== 'dismissed')
  const mails = waiting.filter((m) => kind === 'all' || m.st === kind)
  const views = [
    { key: 'all', label: 'All', count: waiting.length },
    { key: 'ready', label: 'Ready', count: waiting.filter((m) => m.st === 'ready').length },
    { key: 'dupe', label: 'Duplicate', count: waiting.filter((m) => m.st === 'dupe').length },
    { key: 'attach', label: 'Matches an order', count: waiting.filter((m) => m.st === 'attach').length },
  ]

  const handle = (m: MailItem, how: Handled) => {
    setHandled((h) => ({ ...h, [m.s]: how }))
    toast({
      title: how === 'kept' ? 'Marked as a duplicate' : 'Dismissed',
      rec: orderNoOf(m),
      text: how === 'kept' ? 'No order was created.' : 'It stays in the mailbox, not in the queue.',
      action: {
        label: 'Undo',
        undo: true,
        on: () =>
          setHandled((h) => {
            const { [m.s]: _undone, ...rest } = h
            return rest
          }),
      },
    })
  }

  return (
    <>
      <PageHead
        title="Order intake"
        sub={mailboxAddress(tenant.name)}
        actions={
          <>
            <Btn
              variant="outline"
              {...blockedBy(!can('config') && 'Mailbox settings are for people who can change company settings. Ask a company admin for access.')}
              onClick={() => navigate({ to: '/integ' })}
            >
              Mailbox settings
            </Btn>
            <Btn onClick={() => navigate({ to: '/orders/new' })}>＋ Manual order</Btn>
          </>
        }
      />

      <Banner tone="info" title={<>Nothing is created automatically</>}>We read the message and its attachments and fill the order for you. A person confirms before
          it becomes work.
          <div className="mt-1 text-13">
            An address misread from an email is the failure this step exists to prevent.
          </div></Banner>

      {waiting.length ? (
        <div className="mt-4 mb-3 flex flex-wrap gap-2">
          <QuickViews views={views} active={kind} onPick={setKind} />
        </div>
      ) : null}
      {mails.length ? (
        mails.map((m) => <MailCard key={m.s} m={m} kept={handled[m.s] === 'kept'} onHandle={(how) => handle(m, how)} />)
      ) : (
        <Card>
          <Empty icon="✓" action={<Btn size="sm" onClick={() => navigate({ to: '/orders/new' })}>Manual order</Btn>}>
            {waiting.length ? 'Nothing of this kind is waiting. Pick All to see the rest.' : `Nothing waiting. New mail to ${mailboxAddress(tenant.name)} appears here.`}
          </Empty>
        </Card>
      )}
    </>
  )
}

export default function IntakeRoute() {
  return (
    <RequireCap cap="all">
      <Intake />
    </RequireCap>
  )
}
