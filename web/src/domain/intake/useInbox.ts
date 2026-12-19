import { useMemo } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { PRODUCTS } from '@/data/catalog'
import { currentClients, useClients } from '@/domain/company/clients'
import { useBook } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import { priceFor } from '@/domain/clients/clientPrices'
import { dueFor, tierOf } from '@/domain/assignment/sla'
import { addOrder, nextOrderId } from '@/domain/orders/orders'
import { reviseOrder } from '@/domain/orders/reviseOrder'
import { orderFromDraft } from '@/domain/orders/orderFromDraft'
import { handleMail, useMailHandled, type DraftDecision } from '@/domain/orders/intakeMail'
import type { Seen } from '@/domain/orders/orders.api'
import { now } from '@/shared/lib/clock'
import type { DraftChange, IntakeEvent, Reading, WireDraft } from './intake.api'
import { isProblem, placeOf, queueOf, type Names } from './takeIn'
import { todayOf } from './today'
import { seedDrafts } from './seedDrafts'
import { seedHistory } from './seedHistory'
import { useDraft, useDrafts, useIntakeAddress, useIntakeCaps, useIntakeWrites, type IntakeOutcome } from './useIntakeServer'

type View = 'waiting' | 'created' | 'dismissed'

const REQUIRED = ['client_id', 'product_id', 'property_street', 'property_city', 'property_state'] as const

const ok: IntakeOutcome = { error: null, stale: false, duplicate: false, code: null, fields: [] }

const refused = (error: string, code: string | null = null, fields: string[] = []): IntakeOutcome => ({ ...ok, error, code, fields, duplicate: code === 'intake.duplicate_order' })

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function acted(held: Reading | undefined, value: unknown): Reading {
  const found = held ?? { state: 'typed', source: null, options: [], by: 'rules' }
  const picked = found.options.find((o) => same(o.value, value))
  return picked ? { ...found, state: 'chosen', source: picked.source } : { ...found, state: 'typed', source: null }
}

function changed(d: WireDraft, body: DraftChange): WireDraft {
  const { confirm = [], leave_for_searcher: leave = [], ...sent } = body
  const readings = { ...d.readings }
  const values: Record<string, unknown> = { ...d }
  for (const [name, value] of Object.entries(sent)) {
    const stored = name === 'buyers' || name === 'sellers' ? (value ?? []) : value
    values[name] = stored
    readings[name] = acted(readings[name], stored)
  }
  for (const name of confirm) if (!(name in sent) && readings[name]) readings[name] = { ...readings[name], state: 'confirmed' }
  for (const name of leave) readings[name] = { ...(readings[name] ?? acted(undefined, null)), state: 'left_for_searcher' }
  const next = { ...(values as unknown as WireDraft), readings, corrected: [...new Set([...d.corrected, ...Object.keys(sent), ...confirm, ...leave])] }
  return { ...next, missing: REQUIRED.filter((n) => !next[n]) }
}

const toCheck = (d: WireDraft): string[] => Object.entries(d.readings).filter(([, r]) => isProblem(r.state)).map(([n]) => n)

function decided(d: WireDraft, how: DraftDecision | string | undefined): WireDraft {
  if (!how || typeof how === 'string') return d
  const next = (how.changes ?? []).reduce(changed, d)
  if (how.order) return { ...next, status: 'created', order_number: how.order, applied: !!how.applied }
  if (how.dismissed) return { ...next, status: 'dismissed', dismiss_reason: how.dismissed }
  return { ...next, status: toCheck(next).length || next.missing.length || next.duplicate_of_order_number || next.kind !== 'new_order' ? 'needs_review' : 'ready' }
}

export function useSeedDrafts(): WireDraft[] {
  const handled = useMailHandled()
  return useMemo(() => seedDrafts(now()).map((d) => decided(d, handled[d.id])), [handled])
}

export function useDraftHistory(draft: WireDraft | null): IntakeEvent[] {
  const server = useIntakeCaps().view
  const { me } = useSession()
  const handled = useMailHandled()
  const served = useDraft(server && draft ? draft.id : null).data?.history
  const id = draft?.id
  const seeded = useMemo(() => (!server && id ? seedHistory(id, handled[id], me.n, now()) : []), [server, id, handled, me.n])
  return server ? (served ?? []) : seeded
}

const CANNOT_RETRY = 'This mail could not be read; ask the client to send it again.'

const inView = (d: WireDraft, view: View) =>
  view === 'waiting' ? d.status === 'ready' || d.status === 'needs_review' : d.status === (view === 'created' ? 'created' : 'dismissed')

const CONFIRMABLE = new Set(['read', 'unsure', 'unreadable'])
const REVISABLE = new Set(['client_file_number', 'property_street', 'property_city', 'property_state', 'property_zip', 'parcel_number', 'instructions', 'buyers', 'sellers'])
const CLOSED = 'This draft is already decided; reopen it first if it was dismissed.'
const NOTHING_TO_APPLY = 'Only an open draft that matches an order, with a detail the order can take, can update it.'

const APPLIED: Record<string, (d: WireDraft) => ['bw' | 'pi' | 'ad', string]> = {
  buyers: (d) => ['bw', d.buyers.join('; ')],
  parcel_number: (d) => ['pi', d.parcel_number ?? ''],
  property_street: (d) => ['ad', placeOf(d) ?? ''],
}

function useSeedWrites(drafts: WireDraft[]) {
  const { me } = useSession()
  const handled = useMailHandled()
  return useMemo(() => {
    const find = (id: string) => drafts.find((d) => d.id === id)
    const kept = (id: string): DraftDecision => {
      const how = handled[id]
      return how && typeof how !== 'string' ? how : {}
    }
    const save = (id: string, how: DraftDecision | null, number?: string): Promise<IntakeOutcome> => {
      const no = handleMail(me, id, how)
      return Promise.resolve(no ? refused(no) : { ...ok, ...(number ? { number } : {}) })
    }
    const settled = (d: WireDraft): IntakeOutcome | null =>
      d.reading === 'reading' ? refused('Still reading the form…', 'intake.still_reading') : toCheck(d).length ? refused('Some details still need checking before this becomes an order.', 'intake.to_check', toCheck(d)) : null
    const closed = Promise.resolve(refused(CLOSED, 'intake.draft_closed'))
    const unfit = (d: WireDraft, body: DraftChange): IntakeOutcome | null => {
      const left = (body.leave_for_searcher ?? []).filter((n) => (REQUIRED as readonly string[]).includes(n))
      if (left.length) return refused('An order cannot be made without this, so it cannot be left for the searcher.', 'intake.cannot_leave', left)
      const values: Record<string, unknown> = { ...d }
      const wrong = (body.confirm ?? []).filter((n) => !(n in body) && d.readings[n]?.state !== 'confirmed' && (!CONFIRMABLE.has(d.readings[n]?.state ?? '') || !values[n]))
      return wrong.length ? refused('Only a detail that was read can be confirmed; choose or type this one.', 'intake.cannot_confirm', wrong) : null
    }
    return {
      change: (id: string, body: DraftChange) => {
        const d = find(id)
        if (!d || !inView(d, 'waiting')) return closed
        const stop = unfit(d, body)
        if (stop) return Promise.resolve(stop)
        const how = kept(id)
        return save(id, { ...how, changes: [...(how.changes ?? []), body] })
      },
      create: (id: string, confirmDuplicate = false) => {
        const d = find(id)
        if (!d || !inView(d, 'waiting')) return closed
        const stop = settled(d)
        if (stop) return Promise.resolve(stop)
        if (d.missing.length) return Promise.resolve(refused('The draft is not complete enough to become an order; each field names what it needs.', 'intake.draft_incomplete', d.missing))
        if (d.duplicate_of_order_number && !confirmDuplicate)
          return Promise.resolve(refused(`Order ${d.duplicate_of_order_number} is open for this client with the same file number or address. Confirm to create another.`, 'intake.duplicate_order'))
        const client = d.client_id ?? ''
        const product = d.product_id ?? ''
        const number = nextOrderId()
        const due = dueFor(client, product, d.tier, currentClients().find((c) => c.n === client))
        const fee = Math.round((priceFor(client, product) + tierOf(d.tier).up) * 100) / 100
        const draft = {
          addr: [d.property_street, d.property_city].filter(Boolean).join(', '),
          county: (d.county_id ?? '').split(',')[0] ?? '',
          st: d.property_state ?? '',
          parcel: d.parcel_number ?? '',
          client,
          product,
          ref: d.client_file_number ?? '',
          eff: '',
          buyer: d.buyers.join('; '),
          seller: d.sellers.join('; '),
          instr: d.instructions.map((i) => i.text).join('\n'),
          tier: d.tier,
        }
        const no = addOrder(me, orderFromDraft(draft, { id: number, due: due.at, fee, recv: now() }))
        return no ? Promise.resolve(refused(no)) : save(id, { ...kept(id), order: number }, number)
      },
      apply: (id: string, _seen: Seen, _order: string) => {
        const d = find(id)
        const order = d?.duplicate_of_order_number
        const nothing = Promise.resolve(refused(NOTHING_TO_APPLY, 'intake.nothing_to_apply'))
        if (!d || !order || !inView(d, 'waiting')) return nothing
        const stop = settled(d)
        if (stop) return Promise.resolve(stop)
        if (!d.changes.some((c) => REVISABLE.has(c.field))) return nothing
        const applied = d.changes.filter((c) => APPLIED[c.field])
        const no = applied.length ? reviseOrder(me, order, Object.fromEntries(applied.map((c) => APPLIED[c.field]?.(d) ?? [])), applied.map((c) => c.field)) : null
        if (no) return Promise.resolve(refused(no))
        return save(id, { ...kept(id), order, applied: true }, order)
      },
      dismiss: (id: string, reason: string) => {
        const d = find(id)
        return d && inView(d, 'waiting') ? save(id, { ...kept(id), dismissed: reason }) : closed
      },
      retry: (id: string) => {
        const d = find(id)
        if (!d || !inView(d, 'waiting')) return closed
        if (d.problem === 'too_large' || d.problem === 'unreadable') return Promise.resolve(refused(CANNOT_RETRY, 'intake.cannot_retry'))
        return save(id, { ...kept(id), retried: now().toISOString() })
      },
      reopen: (id: string) => {
        if (find(id)?.status !== 'dismissed') return Promise.resolve(refused('Only a dismissed draft can be reopened.', 'intake.draft_not_dismissed'))
        const { dismissed: _was, ...rest } = kept(id)
        return save(id, rest)
      },
    }
  }, [drafts, handled, me])
}

export type Choices = Record<'client' | 'product' | 'county' | 'due', readonly (readonly [string, string])[]>

const TIERS = [['standard', 'Standard'], ['priority', 'Priority'], ['rush', 'Rush']] as const

export function useChoices(): Choices {
  const server = useIntakeCaps().view
  const clients = useClients()
  const products = useBook().products
  const counties = useCoverage().counties
  return useMemo(
    () => ({
      client: clients.filter((c) => !server || c.id).map((c) => [server ? (c.id ?? '') : c.n, c.n] as const),
      product: server ? products.map((p) => [p.id, p.name] as const) : PRODUCTS.map((p) => [p.id, p.n] as const),
      county: counties.filter((c) => !server || c.id).map((c) => [server ? (c.id ?? '') : `${c.n}, ${c.st}`, `${c.n}, ${c.st}`] as const),
      due: TIERS,
    }),
    [server, clients, products, counties],
  )
}

const namesOf = (c: Choices, codes: ReadonlyMap<string, string>): Names => {
  const find = (list: Choices['client']) => (id: string) => list.find(([v]) => v === id)?.[1] ?? id
  return { client: find(c.client), code: (id) => codes.get(id) ?? find(c.client)(id), product: find(c.product), county: find(c.county) }
}

export function useInbox(view: View) {
  const server = useIntakeCaps().view
  const ready = useDrafts('ready')
  const review = useDrafts('needs_review')
  const created = useDrafts('created')
  const dismissed = useDrafts('dismissed')
  const live = useIntakeWrites()
  const seed = useSeedDrafts()
  const seedWrites = useSeedWrites(seed)
  const choices = useChoices()
  const clients = useClients()
  const names = useMemo(() => namesOf(choices, new Map(clients.map((c) => [server ? (c.id ?? '') : c.n, c.dn || c.n]))), [choices, clients, server])
  const lists = view === 'waiting' ? [review, ready] : view === 'created' ? [created] : [dismissed]
  const [a, b, c, e] = [review.data, ready.data, created.data, dismissed.data]
  const drafts = useMemo(() => {
    const fetched = view === 'waiting' ? [...(a ?? []), ...(b ?? [])] : (view === 'created' ? c : e) ?? []
    return queueOf(server ? fetched : seed.filter((d) => inView(d, view)))
  }, [server, seed, view, a, b, c, e])
  const paused = useIntakeAddress().data?.automatic_paused ?? false
  const today = useMemo(
    () => (server ? todayOf([...(a ?? []), ...(b ?? [])], c ?? [], true, paused) : todayOf(seed.filter((d) => inView(d, 'waiting')), seed.filter((d) => inView(d, 'created')), false, false)),
    [server, seed, a, b, c, paused],
  )
  const writes = server ? { change: live.change, create: live.create, apply: live.apply, dismiss: live.dismiss, reopen: live.reopen, retry: live.retry } : seedWrites
  const counts = { created: server ? (c?.length ?? 0) : seed.filter((d) => inView(d, 'created')).length, dismissed: server ? (e?.length ?? 0) : seed.filter((d) => inView(d, 'dismissed')).length }
  return { drafts, counts, loading: server && lists.some((q) => q.isLoading), failed: server && lists.some((q) => q.isError), capped: server && lists.some((q) => (q.data?.length ?? 0) >= 200), server, writes, names, today, paused }
}
