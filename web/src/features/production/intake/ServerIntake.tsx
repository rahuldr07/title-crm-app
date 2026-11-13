import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Anchor } from '@/shared/ui/Anchor'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { Fault } from '@/shared/ui/Fault'
import { Inline, Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { QuickViews } from '@/shared/ui/QuickViews'
import { Zone } from '@/shared/ui/Zone'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtDT } from '@/shared/lib/format'
import { useClients } from '@/domain/company/clients'
import { useBook } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import { etWall } from '@/domain/orders/orders.map'
import { attachmentHref, type WireDraft } from '@/domain/intake/intake.api'
import { useDrafts, useIntakeAddress, useIntakeCaps, useIntakeWrites, useIntakeWritesPending, useWaitingCount } from '@/domain/intake/useIntakeServer'
import { DraftForm } from './DraftForm'
import { FIELD_NAME, missingText, sizeText } from './draftText'

type View = 'waiting' | 'created' | 'dismissed'

const STATE: Record<WireDraft['status'], [string, 'v' | 'b' | 'r' | 'n']> = {
  ready: ['Ready to create', 'v'],
  needs_review: ['Needs a look', 'r'],
  created: ['Order created', 'b'],
  dismissed: ['Dismissed', 'n'],
}

function DraftCard({ d, refuse }: { d: WireDraft; refuse: (refused: string | null) => boolean }) {
  const navigate = useGo()
  const caps = useIntakeCaps()
  const writes = useIntakeWrites()
  const pending = useIntakeWritesPending()
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const clients = useClients()
  const products = useBook().products
  const counties = useCoverage().counties
  const [label, kind] = STATE[d.status]
  const client = clients.find((c) => c.id === d.client_id)
  const product = products.find((p) => p.id === d.product_id)
  const county = counties.find((c) => c.id === d.county_id)
  const open = d.status === 'ready' || d.status === 'needs_review'
  const blank = <span className="text-warning-strong">Not found in the email</span>
  const read = (key: string, value: string | null | undefined) =>
    value ? (
      <span>
        {value}
        {d.evidence[key] ? <span className="block text-13">read from “{d.evidence[key]}”</span> : null}
      </span>
    ) : (
      blank
    )
  const place = [d.property_street, d.property_city, [d.property_state, d.property_zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')

  const create = async (confirmDuplicate = false, strict = false): Promise<void> => {
    const out = await writes.create(d.id, confirmDuplicate)
    if (out.duplicate && !confirmDuplicate) {
      ask({
        intent: 'override',
        title: 'This looks like an order you already have',
        body: out.error ?? '',
        confirm: 'Create it anyway',
        cancel: 'Do not create',
        onConfirm: () => create(true, true),
      })
      return
    }
    if (out.error) {
      if (strict) throw new Refusal(out.error)
      refuse(out.error)
      return
    }
    refuse(null)
    const made = out.number ?? ''
    const openIt = () => navigate({ to: '/orders/$orderId', params: { orderId: made } })
    toast({ title: 'Order created', rec: made, ...(made ? { link: { label: 'Open order', on: openIt } } : {}) })
  }

  const fix = () =>
    openModal({
      title: 'Fix the draft',
      body: (
        <DraftForm
          draft={d}
          onCancel={closeModal}
          onSave={async (change) => {
            const out = await writes.change(d.id, change)
            if (out.error) return out.error
            closeModal()
            toast({ title: 'Draft saved' })
            return null
          }}
        />
      ),
    })

  const dismiss = () =>
    ask({
      intent: 'check',
      title: 'Dismiss this email?',
      body: 'No order is created. The email stays under Dismissed and can be brought back.',
      reason: { label: 'Why it is dismissed', placeholder: 'For example: not an order, or already keyed by hand' },
      confirm: 'Dismiss',
      cancel: 'Keep it',
      onConfirm: async (why) => {
        const out = await writes.dismiss(d.id, why ?? '')
        if (out.error) throw new Refusal(out.error)
        toast({ title: 'Email dismissed' })
      },
    })

  return (
    <Card bottom={13}>
      <CardHead
        title={
          <div>
            <h2 className="text-base m-0">{d.message.subject ?? 'No subject'}</h2>
            <div className="text-13 mt-0.5">
              {d.message.from_name ? `${d.message.from_name} · ` : ''}
              {d.message.from_address} · {fmtDT(etWall(d.message.received_at))} <Zone z="ET" />
            </div>
          </div>
        }
        actions={<Chip kind={kind}>{label}</Chip>}
      />
      <CardBody>
        {d.duplicate_of_order_number && open ? (
          <Banner tone="warning" margin="0 0 12px" title={`Looks like order ${d.duplicate_of_order_number}`}>
            The same file number or address is already on an open order for this client.
          </Banner>
        ) : null}
        {d.missing.length && open ? <Note bottom={12}>Still needed before an order can be created: {missingText(d.missing)}.</Note> : null}
        <KeyValues
          rows={[
            [FIELD_NAME.client_id, client ? client.dn || client.n : blank],
            [FIELD_NAME.client_file_number, read('client_file_number', d.client_file_number)],
            [FIELD_NAME.product_id, product ? `${product.code} — ${product.name}` : blank],
            [FIELD_NAME.tier, d.tier === 'standard' ? 'Standard' : d.tier === 'priority' ? 'Priority' : 'Rush'],
            ['Property', read('property_street', place || null)],
            [FIELD_NAME.county_id, county ? `${county.n}, ${county.st}` : blank],
            ...(d.buyers.length ? ([[FIELD_NAME.buyers, d.buyers.join(', ')]] as [string, string][]) : []),
          ]}
        />
        {d.message.attachments.length ? (
          <Inline wrap gap={8} className="mt-3">
            {d.message.attachments.map((a) => (
              <Anchor key={a.id} href={attachmentHref(a.id)} className="tf-badge">
                {a.filename} · {sizeText(a.size)}
              </Anchor>
            ))}
          </Inline>
        ) : null}
        {d.message.attachments_dropped ? <Note top={8}>{d.message.attachments_dropped} attachment{d.message.attachments_dropped === 1 ? ' was' : 's were'} too large or not allowed, and not kept.</Note> : null}
        {d.status === 'dismissed' && d.dismiss_reason ? <Note top={10}>Dismissed: {d.dismiss_reason}</Note> : null}
        <Inline wrap gap={8} className="mt-4">
          {open ? (
            <>
              <Btn busy={pending} {...blockedBy(!caps.manage && 'Creating an order from a draft needs permission to manage order intake.', !caps.create && 'Creating an order needs permission to create orders.', d.missing.length ? `Fix the draft first: ${missingText(d.missing)}.` : null)} onClick={() => void create()}>
                Create order
              </Btn>
              <Btn variant="outline" {...blockedBy(!caps.manage && 'Changing a draft needs permission to manage order intake.')} onClick={fix}>
                Fix the draft
              </Btn>
              <Btn variant="outline" {...blockedBy(!caps.manage && 'Dismissing needs permission to manage order intake.')} onClick={dismiss}>
                Dismiss
              </Btn>
            </>
          ) : null}
          {d.status === 'created' && d.order_number ? (
            <Btn variant="outline" onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: d.order_number ?? '' } })}>
              Open order {d.order_number}
            </Btn>
          ) : null}
          {d.status === 'dismissed' ? (
            <Btn variant="outline" {...blockedBy(!caps.manage && 'Bringing it back needs permission to manage order intake.')} onClick={() => void writes.reopen(d.id).then((o) => refuse(o.error))}>
              Bring back
            </Btn>
          ) : null}
        </Inline>
      </CardBody>
    </Card>
  )
}

export function ServerIntake() {
  const navigate = useGo()
  const address = useIntakeAddress()
  const [view, setView] = useState<View>('waiting')
  const ready = useDrafts('ready')
  const review = useDrafts('needs_review')
  const created = useDrafts('created')
  const dismissed = useDrafts('dismissed')
  const waitingCount = useWaitingCount()
  const [fault, refuse] = useRefusal()
  const { toast } = useUi()
  const lists = view === 'waiting' ? [review, ready] : view === 'created' ? [created] : [dismissed]
  const shown = lists.flatMap((q) => q.data ?? []).sort((a, b) => b.message.received_at.localeCompare(a.message.received_at))
  const loading = lists.some((q) => q.isLoading)
  const failed = lists.some((q) => q.isError)
  const capped = lists.some((q) => (q.data?.length ?? 0) >= 200)
  const waiting = waitingCount.data?.count ?? (review.data?.length ?? 0) + (ready.data?.length ?? 0)
  const mailbox = address.data?.address ?? null

  const copy = () =>
    void navigator.clipboard
      .writeText(mailbox ?? '')
      .then(() => toast({ title: 'Address copied', tone: 'mini' }))
      .catch(() => refuse('The address could not be copied. Select it and copy it by hand.'))

  return (
    <>
      <PageHead
        title="Order intake"
        sub={`${waiting} waiting`}
        actions={<Btn variant="outline" onClick={() => navigate({ to: '/orders/new' })}>Manual order</Btn>}
      />
      <Card padded className="mb-4">
        <div className="text-13">Forward or CC client order emails to</div>
        <Inline wrap gap={10} className="mt-1">
          <b className="font-mono break-all">{mailbox ?? (address.isLoading ? 'Loading…' : 'No address yet. Someone who manages order intake opens this page to create it.')}</b>
          {mailbox ? (
            <Btn size="sm" variant="outline" onClick={copy}>
              Copy
            </Btn>
          ) : null}
        </Inline>
        <Note top={8}>Each email becomes a draft below. Nothing becomes an order until a person presses Create order.</Note>
      </Card>
      <Fault text={fault ?? (failed ? 'The drafts could not be read from the server. Reload to try again.' : null)} />
      <div className="mb-3 flex flex-wrap gap-2">
        <QuickViews
          views={[
            { key: 'waiting', label: 'Waiting', count: waiting },
            { key: 'created', label: 'Created' },
            { key: 'dismissed', label: 'Dismissed' },
          ]}
          active={view}
          onPick={(k) => setView(k as View)}
        />
      </div>
      {loading ? <Note top={12}>Loading the drafts.</Note> : null}
      {capped ? <Note bottom={12}>Showing the newest 200 of each kind.</Note> : null}
      {shown.map((d) => (
        <DraftCard key={d.id} d={d} refuse={refuse} />
      ))}
      {!loading && !shown.length ? (
        <Card>
          <Empty icon="✓">{view === 'waiting' ? 'No emails waiting. Forward an order email to the address above and it appears here.' : 'Nothing here.'}</Empty>
        </Card>
      ) : null}
    </>
  )
}
