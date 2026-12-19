import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useWaiting } from '@/domain/assignment/useAssignmentServer'
import { useDraftDocuments } from '@/domain/intake/useDocuments'
import { useDraftHistory, useInbox } from '@/domain/intake/useInbox'
import { useIntakeCaps, useIntakeWritesPending } from '@/domain/intake/useIntakeServer'
import { canRetry } from '@/domain/intake/history'
import { LABELS, placeOf, problemsOf, rowsOf, targetOf } from '@/domain/intake/takeIn'
import type { DraftChange, WireDraft } from '@/domain/intake/intake.api'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { DOCK_ROOM, docsKept, keepDocs, type Target } from '@/shared/lib/docView'
import { Refusal } from '@/shared/lib/refusal'
import { otherDialogOpen, shortcutAllowed, singleKeysOn } from '@/shared/lib/shortcuts'
import { Anchor } from '@/shared/ui/Anchor'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { DocDock } from '@/shared/ui/DocDock'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { RequireCap } from '@/shared/ui/RequireCap'
import { RowActions } from '@/shared/ui/RowActions'
import { Seg } from '@/shared/ui/Seg'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useUi } from '@/shared/ui/UiProvider'
import { DISMISS_AS, canApply, dismissReason, statusLine } from './draftText'
import { DraftSheet } from './DraftSheet'
import { Address, InboxHead } from './InboxHead'
import { InboxToday } from './InboxToday'
import { useInboxCount } from './inboxCount'
import { InboxQueue } from './InboxQueue'
import { LIST_ID } from './useListFold'

type View = 'waiting' | 'created' | 'dismissed'

const Key = ({ k }: { k: string }) => (
  <kbd aria-hidden="true" className="tf-kbd ml-1 border-current text-current opacity-90 pointer-coarse:hidden max-[820px]:hidden @max-[32rem]:hidden">
    {k}
  </kbd>
)

const measure = (box: HTMLElement | null) => {
  if (box) document.documentElement.style.setProperty('--actions-h', `${box.offsetHeight}px`)
}

const firstOf = (box: HTMLElement | null): HTMLElement | null =>
  box?.querySelector<HTMLElement>('[data-fix] :is(input, textarea, button)') ?? box?.querySelector<HTMLElement>('[data-primary]:not([disabled])') ?? box?.querySelector<HTMLElement>('[data-actions] button:not([disabled])') ?? null

function Inbox() {
  const { me, authState } = useSession()
  const navigate = useGo()
  const { toast } = useUi()
  const ask = useConfirm()
  const caps = useIntakeCaps()
  const pending = useIntakeWritesPending()
  const [view, setView] = useState<View>('waiting')
  const { drafts, counts, loading, failed, capped, server, writes, names, today, paused } = useInbox(view)
  const waiting = useInboxCount() ?? drafts.length
  const toGive = useWaiting().data?.total ?? 0
  const [cur, setCur] = useState<string | null>(null)
  const [shut, setShut] = useState(false)
  const [arrived, setArrived] = useState(0)
  const [fixingId, setFixingId] = useState<string | null>(null)
  const fresh = useRef(false)
  const [target, setTarget] = useState<Target | null>(null)
  const [lit, setLit] = useState<string | null>(null)
  const [open, setOpen] = useState(() => !docsKept(me.id).closed && !matchMedia('(max-width: 820px)').matches)
  const [fault, refuse] = useRefusal()
  const details = useRef<HTMLDivElement>(null)
  const [listed, setListed] = useState(() => docsKept(me.id).list ?? true)
  const turned = useRef(false)
  const bar = useRef<HTMLDivElement>(null)
  const found = drafts.findIndex((d) => d.id === cur)
  const at = Math.max(0, found)
  const draft: WireDraft | null = found >= 0 ? (drafts[found] ?? null) : null
  const set = useDraftDocuments(draft)
  const history = useDraftHistory(draft)
  const rows = useMemo(() => (draft ? rowsOf(draft, names) : []), [draft, names])
  const problems = problemsOf(rows)
  const spots = useMemo(
    () => [...rows.flatMap((r) => (r.target ? [r.target] : [])), ...(draft?.instructions ?? []).map((ins, i) => targetOf(`instruction-${i}`, 'This instruction', ins.source))],
    [rows, draft],
  )
  const live = draft?.status === 'ready' || draft?.status === 'needs_review'
  const like = live ? draft.duplicate_of_order_number : null
  const revised = !!like && !!draft?.changes.length
  const dismissAs = draft && (draft.kind === 'cancel' || draft.kind === 'question' || draft.kind === 'not_order') ? dismissReason(draft.kind, !!like) : null
  const cancelling = live && draft?.kind === 'cancel' && !!like
  const quiet = live && !!dismissAs && !cancelling
  const place = `${at + 1} of ${view === 'waiting' ? waiting : drafts.length}`

  const go = (id: string | undefined) => {
    if (!id) return
    refuse(null)
    setShut(false)
    setCur(id)
    setTarget(null)
    setLit(null)
    fresh.current = true
    setArrived((n) => n + 1)
  }
  const step = (by: number) => go(drafts[(at + by + drafts.length) % Math.max(1, drafts.length)]?.id)
  const onwards = () => drafts[at + 1]?.id ?? drafts[at - 1]?.id

  useEffect(() => {
    const box = bar.current
    if (!box) return
    const seen = new ResizeObserver(() => measure(box))
    seen.observe(box)
    return () => {
      seen.disconnect()
      document.documentElement.style.removeProperty('--actions-h')
    }
  }, [draft?.id])

  useEffect(() => {
    if (!arrived) return
    measure(bar.current)
    const el = firstOf(details.current)
    el?.focus()
    const fix = el?.closest('[data-fix]')
    const room = innerHeight - (bar.current?.offsetHeight ?? 0) - (document.querySelector('.tf-topbar')?.getBoundingClientRect().height ?? 0)
    if (fix) fix.scrollIntoView({ block: fix.getBoundingClientRect().height > room ? 'start' : 'nearest' })
    else if (fresh.current) details.current?.querySelector('h2')?.scrollIntoView({ block: 'start' })
    fresh.current = false
  }, [arrived])

  const manage = server && !caps.manage && 'Taking in an order needs permission to manage order intake.'
  const reading = draft?.reading === 'reading' && 'The form is still being read. Create waits, so the order is not made from the email alone.'
  const wait = reading || (problems.length ? `Still to check: ${problems.map((k) => LABELS[k]).join(', ')}`.replace(/([^.])$/, '$1.') : null)
  const making = server && !caps.create && 'Creating an order needs permission to create orders.'
  const gate = blockedBy(manage, making, wait)
  const start = blockedBy(manage, making, reading)
  const closed = blockedBy(server && !caps.manage && 'Changing a draft needs permission to manage order intake.')
  const update = blockedBy(manage, !!draft && !canApply(draft) && 'Only the product, speed or county changed. Ask a lead to change it on the order.', wait)

  const create = async (confirmDuplicate = false) => {
    if (!draft) return
    const next = onwards()
    const out = await writes.create(draft.id, confirmDuplicate)
    if (!refuse(out.error)) return
    const made = out.number ?? ''
    toast({ title: `Order ${made} created`, text: 'The form and email are saved on it.', link: { label: 'Open order', on: () => navigate({ to: '/orders/$orderId', params: { orderId: made } }) } })
    go(next)
  }

  const apply = async () => {
    if (!draft || !like) return
    const next = onwards()
    const out = await writes.apply(draft.id, { expected_status: draft.duplicate_of_order_status ?? '', lock_version: draft.duplicate_of_order_version ?? 0 }, like)
    if (out.stale) return toast({ title: 'Someone else changed this order', rec: like, text: out.error ?? '', tone: 'warn' })
    if (!refuse(out.error)) return
    toast({ title: `Order ${like} updated`, text: 'The revised form is saved on it.', link: { label: 'Open order', on: () => navigate({ to: '/orders/$orderId', params: { orderId: like } }) } })
    go(next)
  }

  const dismiss = (reason?: string) => {
    if (!draft) return
    const next = onwards()
    let gone = false
    const done = async (why: string) => {
      const out = await writes.dismiss(draft.id, why)
      if (out.error) throw new Refusal(out.error)
      toast({ title: 'Email dismissed', text: 'It is kept under Dismissed and can be brought back.' })
      gone = true
      go(next)
    }
    if (reason) return void done(reason).catch((e: unknown) => refuse(e instanceof Error ? e.message : null))
    ask({
      intent: 'check',
      title: 'Not an order?',
      body: 'No order is created. The email stays under Dismissed and can be brought back.',
      reason: { label: 'Why it is not an order', placeholder: 'For example: a question about an order, or already keyed by hand' },
      confirm: 'Dismiss',
      cancel: 'Keep it',
      onConfirm: (why) => done(why ?? ''),
      focusAfter: () => (gone ? firstOf(details.current) : null),
    })
  }

  const again = () => {
    if (draft) void writes.retry(draft.id).then((o) => refuse(o.error))
  }

  const fix = async (body: DraftChange): Promise<string | null> => {
    if (!draft) return null
    const out = await writes.change(draft.id, body)
    if (out.error) return out.error
    setArrived((n) => n + 1)
    return null
  }

  const enter = () => {
    if (!live || shut) return
    if (cancelling) return navigate({ to: '/orders/$orderId', params: { orderId: like } })
    if (quiet) return closed.disabled || pending ? undefined : dismiss(dismissAs)
    if (problems.length) return setArrived((n) => n + 1)
    if (revised) return update.disabled || pending ? undefined : void apply()
    if (like) return closed.disabled || pending ? undefined : dismiss(`Duplicate of order ${like}`)
    if (!gate.disabled && !pending) void create()
  }

  const keys = useRef({ step, enter })
  useEffect(() => {
    keys.current = { step, enter }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented || authState === 'locked' || otherDialogOpen()) return
      const el = document.activeElement
      if (!shortcutAllowed(el)) return
      const by = { ArrowDown: 1, ArrowUp: -1, j: 1, k: -1 }[e.key]
      if (by && (e.key.startsWith('Arrow') || singleKeysOn(me.id))) {
        e.preventDefault()
        keys.current.step(by)
      } else if (e.key === 'Enter' && !el?.closest('button, a, summary, [role="button"], [role="radio"], [role="tab"], [role="separator"]')) {
        e.preventDefault()
        keys.current.enter()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [me.id, authState])

  useEffect(() => {
    if (!turned.current) return
    turned.current = false
    const to = listed ? document.getElementById(LIST_ID)?.querySelector<HTMLElement>('[aria-current]') : document.querySelector<HTMLElement>('[data-unfold]')
    to?.focus()
  }, [listed])

  const fold = (show: boolean) => { keepDocs(me.id, { list: show }); turned.current = true; setListed(show) }

  const point = (t: Target | null, show?: boolean) => {
    setTarget(t)
    if (show) setOpen(true)
  }
  const saving = pending ? 'Another change is being saved.' : null
  const head = view === 'waiting' ? `${waiting} waiting` : `${drafts.length} ${view}`

  return (
    <>
      <InboxHead />
      {toGive ? (
        <Note bottom={12}>
          {toGive} {toGive === 1 ? 'order is' : 'orders are'} waiting to be given out.{' '}
          <Anchor href="/team?tab=give" go={() => navigate({ to: '/team', search: { tab: 'give' } })} className="font-semibold text-primary underline">
            Open Team › To give out
          </Anchor>
        </Note>
      ) : null}
      <Fault text={failed ? 'The drafts could not be read from the server. Reload to try again.' : null} />
      {capped ? <Note bottom={12}>Showing the newest 200 of each kind.</Note> : null}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <Seg label="Show" value={view} onChange={(v) => { setView(v); setCur(null); setShut(false) }} options={[['waiting', 'Waiting', waiting], ['created', 'Created', counts.created], ['dismissed', 'Dismissed', counts.dismissed]]} />
          {draft && !loading ? (
            listed ? (
              <Btn size="sm" variant="ghost" aria-expanded="true" aria-controls={LIST_ID} data-fold="" onClick={() => fold(false)}>Hide list</Btn>
            ) : (
              <Btn size="sm" variant="outline" aria-expanded="false" aria-controls={LIST_ID} data-unfold="" onClick={() => fold(true)}>Show list · {head}</Btn>
            )
          ) : null}
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-13 text-ink2">
          <InboxToday today={today} paused={paused} />
          <span>
            <span className="sr-only">{head} · </span>Rush first, then oldest
          </span>
        </span>
      </div>
      {!loading && drafts.length ? <InboxQueue drafts={drafts} current={draft?.id ?? null} shown={!shut} onPick={(id) => (id === draft?.id ? setShut(!shut) : go(id))} names={names} server={server} id={LIST_ID} hidden={!listed} /> : null}
      <DocDock set={set} target={target} spots={spots} onPoint={setLit} open={open} onOpen={setOpen} popOut={draft ? `/orders/inbox/${draft.id}/form` : null} button={false} mainMin={DOCK_ROOM.reviewRem}>
        {loading ? (
          <Note>Loading the drafts from the server.</Note>
        ) : shut ? null : !draft && drafts.length ? (
          <Note>Pick an email above to see its details.</Note>
        ) : !draft ? (
          <Note>{view === 'waiting' ? 'No emails waiting. Each email forwarded to the address below becomes a draft here, and becomes an order when a person creates it, or by itself for clients switched on.' : 'Nothing here.'}</Note>
        ) : (
          <div className="@container">
            <div className="grid gap-(--stack)">
              <div ref={details} className="@container min-w-0 rounded-card border border-border p-(--card-pad)">
                <p className="sr-only" aria-live="polite">
                  {`${place}, ${placeOf(draft) ?? draft.message.subject ?? ''}. ${statusLine(draft, live ? problems.length : 0)}`}
                </p>
                <DraftSheet key={draft.id} draft={draft} history={history} rows={rows} set={set} names={names} server={server} lit={lit} busy={pending} onPoint={point} onFix={fix} calm={quiet && fixingId !== draft.id} docs={
                  <Btn variant="outline" aria-pressed={open && !!set} aria-keyshortcuts="o" {...blockedBy(!set && 'The client documents are still loading.')} onClick={() => setOpen(!open)}>
                    {open && set ? 'Hide client documents' : 'View client documents'}
                    <Key k="O" />
                  </Btn>
                } />
                <div ref={bar} className="sticky bottom-[calc(var(--bar-h)+env(safe-area-inset-bottom))] z-(--z-sticky) border-t border-border bg-card py-3 min-[821px]:bottom-0">
                  <Fault text={fault} />
                  <div data-actions="" className="flex flex-wrap items-center gap-2">
                    {cancelling ? (
                      <>
                        <Btn data-primary="" aria-keyshortcuts="Enter" onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: like } })}>
                          Open order {like}
                          <Key k="Enter" />
                        </Btn>
                        <span className="contents max-[820px]:hidden">
                          <Btn variant="outline" busy={pending} {...closed} onClick={() => dismiss(DISMISS_AS.cancel)}>
                            Dismiss
                          </Btn>
                        </span>
                      </>
                    ) : quiet ? (
                      <>
                        <Btn data-primary="" aria-keyshortcuts="Enter" busy={pending} {...closed} onClick={() => dismiss(dismissAs)}>
                          Dismiss
                          <Key k="Enter" />
                        </Btn>
                        <span className="contents max-[820px]:hidden">
                          <Btn
                            variant="outline"
                            busy={pending}
                            {...start}
                            onClick={() => {
                              if (!problems.length) return void create(!!like)
                              setFixingId(draft.id)
                              setArrived((n) => n + 1)
                            }}
                          >
                            {like ? 'Create as a new order' : 'Create order'}
                          </Btn>
                        </span>
                      </>
                    ) : live && revised ? (
                      <>
                        <Btn data-primary="" aria-keyshortcuts="Enter" busy={pending} {...update} onClick={() => void apply()}>
                          Update<span className="max-[820px]:hidden"> order</span> {like}
                          <Key k="Enter" />
                        </Btn>
                        <span className="contents max-[820px]:hidden">
                          <Btn variant="outline" busy={pending} {...gate} onClick={() => void create(true)}>
                            Create as a new order
                          </Btn>
                        </span>
                      </>
                    ) : live && like ? (
                      <>
                        <Btn data-primary="" busy={pending} {...closed} onClick={() => dismiss(`Duplicate of order ${like}`)}>
                          Dismiss as a duplicate
                        </Btn>
                        <span className="contents max-[820px]:hidden">
                          <Btn variant="outline" busy={pending} {...gate} onClick={() => void create(true)}>
                            Create as a new order
                          </Btn>
                        </span>
                      </>
                    ) : live ? (
                      <Btn data-primary="" aria-keyshortcuts="Enter" busy={pending} {...start} onClick={() => (problems.length ? setArrived((n) => n + 1) : void create())}>
                        {draft.reading === 'reading' ? 'Still reading the form…' : problems.length ? `${problems.length} to check first` : 'Create order'}
                        <Key k="Enter" />
                      </Btn>
                    ) : draft.status === 'created' && draft.order_number ? (
                      <Btn data-primary="" onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: draft.order_number ?? '' } })}>
                        Open order {draft.order_number}
                      </Btn>
                    ) : (
                      <Btn data-primary="" busy={pending} {...closed} onClick={() => void writes.reopen(draft.id).then((o) => refuse(o.error))}>
                        Bring back
                      </Btn>
                    )}
                    {live && canRetry(draft, history) ? (
                      <Btn variant="outline" busy={pending} {...closed} onClick={again}>
                        Try again
                      </Btn>
                    ) : null}
                    <span className="flex-1" />
                    <span className="contents max-[820px]:hidden">
                      {drafts.length > 1 ? (
                        <Btn variant="outline" aria-keyshortcuts="ArrowDown" onClick={() => step(1)}>
                          Skip
                          <Key k="↓" />
                        </Btn>
                      ) : null}
                      {live && !like && !quiet ? (
                        <Btn variant="outline" busy={pending} {...closed} onClick={() => dismiss()}>
                          Not an order
                        </Btn>
                      ) : null}
                    </span>
                    {live || drafts.length > 1 ? (
                      <span className="min-[821px]:hidden">
                        <RowActions
                          name="this email"
                          actions={[
                            ...(quiet && !like ? [{ label: 'Create order', refused: saving ?? gate.why ?? null, onSelect: () => void create() }] : []),
                            ...(cancelling ? [{ label: 'Dismiss', refused: saving ?? closed.why ?? null, onSelect: () => dismiss(DISMISS_AS.cancel) }] : []),
                            ...(live && like && !cancelling ? [{ label: 'Create as a new order', refused: saving ?? gate.why ?? null, onSelect: () => void create(true) }] : []),
                            ...(drafts.length > 1 ? [{ label: 'Skip', onSelect: () => step(1) }] : []),
                            ...(live && !like && !quiet ? [{ label: 'Not an order', refused: saving ?? closed.why ?? null, onSelect: () => dismiss() }] : []),
                          ]}
                        />
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </DocDock>
      <p className="mt-4 text-13 text-ink2">
        <Address />
      </p>
    </>
  )
}

export default function InboxRoute() {
  const onServer = useIntakeCaps().view
  return (
    <RequireCap cap="all">
      <ServerScreen title="Order inbox" needs={['intake.view']} connected={onServer} server={<Inbox />} seed={<Inbox />} />
    </RequireCap>
  )
}
