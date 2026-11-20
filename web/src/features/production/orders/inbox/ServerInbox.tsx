import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Anchor } from '@/shared/ui/Anchor'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { KeyValues } from '@/shared/ui/DetailList'
import { Fault } from '@/shared/ui/Fault'
import { Inline, Note } from '@/shared/ui/Layout'
import { Peek } from '@/shared/ui/Peek'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { TZ, fmtDT } from '@/shared/lib/format'
import { useClients } from '@/domain/company/clients'
import { useBook } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import { etWall } from '@/domain/orders/orders.map'
import { attachmentHref, type WireDraft } from '@/domain/intake/intake.api'
import { useDrafts, useIntakeAddress, useIntakeCaps, useIntakeWrites, useIntakeWritesPending, useWaitingCount } from '@/domain/intake/useIntakeServer'
import { DraftForm } from './DraftForm'
import { FIELD_NAME, missingText, sizeText } from './draftText'
import { InboxHead } from './InboxHead'

type View = 'waiting' | 'created' | 'dismissed'

const STATE: Record<WireDraft['status'], [string, 'v' | 'b' | 'r' | 'n']> = {
  ready: ['Ready to create', 'v'],
  needs_review: ['Needs a look', 'r'],
  created: ['Order created', 'b'],
  dismissed: ['Dismissed', 'n'],
}

const isOpen = (d: WireDraft) => d.status === 'ready' || d.status === 'needs_review'

const placeOf = (d: WireDraft) => [d.property_street, d.property_city, [d.property_state, d.property_zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')

function DraftPeek({ d, shown, fault, refuse, onClose }: { d: WireDraft; shown: boolean; fault: string | null; refuse: (refused: string | null) => boolean; onClose: () => void }) {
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
  const open = isOpen(d)
  const blank = <span className="text-warning-text">Not found in the email</span>
  const read = (key: string, value: string | null | undefined) =>
    value ? (
      <span>
        {value}
        {d.evidence[key] ? <span className="block text-13">read from “{d.evidence[key]}”</span> : null}
      </span>
    ) : (
      blank
    )
  const place = placeOf(d)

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
    onClose()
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
        onClose()
        toast({ title: 'Email dismissed' })
      },
    })

  return (
    <Peek
      open={shown}
      onOpenChange={(to) => !to && onClose()}
      eyebrow={<Chip kind={kind}>{label}</Chip>}
      title={d.message.subject ?? 'No subject'}
      sub={`${d.message.from_name ? `${d.message.from_name} · ` : ''}${d.message.from_address} · ${fmtDT(etWall(d.message.received_at))} ${TZ}`}
      actions={
        <>
          {open ? (
            <>
              <Btn variant="outline" {...blockedBy(!caps.manage && 'Dismissing needs permission to manage order intake.')} onClick={dismiss}>
                Dismiss
              </Btn>
              <Btn variant="outline" {...blockedBy(!caps.manage && 'Changing a draft needs permission to manage order intake.')} onClick={fix}>
                Fix the draft
              </Btn>
              <Btn busy={pending} {...blockedBy(!caps.manage && 'Creating an order from a draft needs permission to manage order intake.', !caps.create && 'Creating an order needs permission to create orders.', d.missing.length ? `Fix the draft first: ${missingText(d.missing)}.` : null)} onClick={() => void create()}>
                Create order
              </Btn>
            </>
          ) : null}
          {d.status === 'created' && d.order_number ? (
            <Btn variant="outline" onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: d.order_number ?? '' } })}>
              Open order {d.order_number}
            </Btn>
          ) : null}
          {d.status === 'dismissed' ? (
            <Btn variant="outline" {...blockedBy(!caps.manage && 'Bringing it back needs permission to manage order intake.')} onClick={() => void writes.reopen(d.id).then((o) => refuse(o.error) && onClose())}>
              Bring back
            </Btn>
          ) : null}
        </>
      }
    >
      <Fault text={fault} />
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
    </Peek>
  )
}

export function ServerInbox() {
  const address = useIntakeAddress()
  const [view, setView] = useState<View>('waiting')
  const [peek, setPeek] = useState<{ id: string; open: boolean } | null>(null)
  const [kept, setKept] = useState<WireDraft | null>(null)
  const ready = useDrafts('ready')
  const review = useDrafts('needs_review')
  const created = useDrafts('created')
  const dismissed = useDrafts('dismissed')
  const waitingCount = useWaitingCount()
  const clients = useClients()
  const products = useBook().products
  const counties = useCoverage().counties
  const [fault, refuse] = useRefusal()
  const lists = view === 'waiting' ? [review, ready] : view === 'created' ? [created] : [dismissed]
  const shown = lists.flatMap((q) => q.data ?? []).sort((a, b) => b.message.received_at.localeCompare(a.message.received_at))
  const loading = lists.some((q) => q.isLoading)
  const failed = lists.some((q) => q.isError)
  const capped = lists.some((q) => (q.data?.length ?? 0) >= 200)
  const waiting = waitingCount.data?.count ?? (review.data?.length ?? 0) + (ready.data?.length ?? 0)
  const mailbox = address.data?.address ?? null
  const found = shown.find((d) => d.id === peek?.id)
  if (found && found !== kept) setKept(found)
  const peeking = !!peek?.open && !!found

  const rows: DataRow[] = shown.map((d) => {
    const client = clients.find((c) => c.id === d.client_id)
    const county = counties.find((c) => c.id === d.county_id)
    const like = isOpen(d) ? d.duplicate_of_order_number : null
    const [label, kind] = like ? ([`Looks like ${like}`, 'r'] as const) : isOpen(d) ? (['To take in', 'b'] as const) : STATE[d.status]
    return {
      id: d.id,
      k: view,
      onClick: () => {
        refuse(null)
        setPeek({ id: d.id, open: true })
      },
      label: `email ${d.message.subject ?? d.message.from_address}`,
      search: `${d.message.subject ?? ''} ${d.message.from_address} ${d.client_file_number ?? ''}`,
      c: [
        { v: placeOf(d) || 'No address read from the email', s: [`Email from ${client ? client.dn || client.n : d.message.from_name || d.message.from_address}`, county?.n].filter(Boolean).join(' · ') },
        { v: client ? client.dn || client.n : null },
        { raw: <Chip kind={kind}>{label}</Chip>, sort: label },
        { v: fmtDT(etWall(d.message.received_at)), sort: d.message.received_at },
        { v: products.find((p) => p.id === d.product_id)?.code ?? null },
      ],
    }
  })

  return (
    <>
      <InboxHead
        count={waiting}
        sub={
          mailbox ? (
            <>
              Forward or CC client order emails to <b className="font-mono break-all">{mailbox}</b> <CopyButton value={mailbox} what="intake address" />
            </>
          ) : address.isLoading ? (
            'Loading the intake address.'
          ) : (
            'No intake address yet. Someone who manages order intake opens this page to create it.'
          )
        }
      />
      <Fault text={failed ? 'The drafts could not be read from the server. Reload to try again.' : peeking ? null : fault} />
      {capped ? <Note bottom={12}>Showing the newest 200 of each kind.</Note> : null}
      <DataTable
        fill
        mobile="cards"
        noun="emails"
        kind="queue"
        pills={[
          { key: 'waiting', label: 'Waiting', count: waiting },
          { key: 'created', label: 'Created' },
          { key: 'dismissed', label: 'Dismissed' },
        ]}
        activePill={view}
        homePill="waiting"
        onPill={(k) => setView(k as View)}
        loading={loading}
        cols={[
          { l: 'Order', w: 220, f: 1.4, card: 'primary' },
          { l: 'Client', w: 110, card: 'secondary' },
          { l: 'Stage', w: 170, card: 'secondary' },
          { l: `Received (${TZ})`, w: 150, card: 'secondary' },
          { l: 'Product', w: 130, card: 'secondary' },
        ]}
        rows={rows}
        emptyText={view === 'waiting' ? 'No emails waiting. Each email forwarded to the address above becomes a draft here, and nothing becomes an order until a person presses Create order.' : 'Nothing here.'}
      />
      {kept ? <DraftPeek d={kept} shown={peeking} fault={fault} refuse={refuse} onClose={() => setPeek((p) => p && { ...p, open: false })} /> : null}
    </>
  )
}
