import { useMemo } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { currentClients } from '@/domain/company/clients'
import { priceFor } from '@/domain/clients/clientPrices'
import { dueFor, tierOf } from '@/domain/assignment/sla'
import { addOrder, nextOrderId } from '@/domain/orders/orders'
import { setOrderField } from '@/domain/orders/orderWrites'
import { orderFromDraft } from '@/domain/orders/orderFromDraft'
import { handleMail, useMailHandled, type DraftDecision } from '@/domain/orders/intakeMail'
import type { Seen } from '@/domain/orders/orders.api'
import { now } from '@/shared/lib/clock'
import type { DraftChange, Reading, WireDraft } from './intake.api'
import { isProblem, placeOf, queueOf } from './takeIn'
import { seedDrafts } from './seedDrafts'
import { useDrafts, useIntakeCaps, useIntakeWrites, type IntakeOutcome } from './useIntakeServer'

type View = 'waiting' | 'created' | 'dismissed'

const REQUIRED = ['client_id', 'product_id', 'property_street', 'property_city', 'property_state'] as const

const ok: IntakeOutcome = { error: null, duplicate: false, code: null, fields: [] }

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

const toCheck = (d: WireDraft): string[] => [...Object.entries(d.readings).filter(([, r]) => isProblem(r.state)).map(([n]) => n), ...d.missing.filter((n) => !d.readings[n])]

function decided(d: WireDraft, how: DraftDecision | string | undefined): WireDraft {
  if (!how || typeof how === 'string') return d
  const next = (how.changes ?? []).reduce(changed, d)
  if (how.order) return { ...next, status: 'created', order_number: how.order, applied: !!how.applied }
  if (how.dismissed) return { ...next, status: 'dismissed', dismiss_reason: how.dismissed }
  return { ...next, status: toCheck(next).length || next.duplicate_of_order_number ? 'needs_review' : 'ready' }
}

export function useSeedDrafts(): WireDraft[] {
  const handled = useMailHandled()
  return useMemo(() => seedDrafts(now()).map((d) => decided(d, handled[d.id])), [handled])
}

const inView = (d: WireDraft, view: View) =>
  view === 'waiting' ? d.status === 'ready' || d.status === 'needs_review' : d.status === (view === 'created' ? 'created' : 'dismissed')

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
    const gone = Promise.resolve(refused('This email is no longer waiting.'))
    return {
      change: (id: string, body: DraftChange) => {
        const how = kept(id)
        return save(id, { ...how, changes: [...(how.changes ?? []), body] })
      },
      create: (id: string, confirmDuplicate = false) => {
        const d = find(id)
        if (!d || !inView(d, 'waiting')) return gone
        const stop = settled(d)
        if (stop) return Promise.resolve(stop)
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
      apply: (id: string, _seen: Seen) => {
        const d = find(id)
        const order = d?.duplicate_of_order_number
        if (!d || !order || !inView(d, 'waiting')) return gone
        const stop = settled(d)
        if (stop) return Promise.resolve(stop)
        for (const c of d.changes) {
          const write = APPLIED[c.field]
          if (!write) continue
          const [key, value] = write(d)
          const no = setOrderField(me, order, key, value)
          if (no) return Promise.resolve(refused(no))
        }
        return save(id, { ...kept(id), order, applied: true }, order)
      },
      dismiss: (id: string, reason: string) => save(id, { ...kept(id), dismissed: reason }),
      reopen: (id: string) => {
        const { dismissed: _was, ...rest } = kept(id)
        return save(id, rest)
      },
    }
  }, [drafts, handled, me])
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
  const lists = view === 'waiting' ? [review, ready] : view === 'created' ? [created] : [dismissed]
  const [a, b, c, e] = [review.data, ready.data, created.data, dismissed.data]
  const drafts = useMemo(() => {
    const fetched = view === 'waiting' ? [...(a ?? []), ...(b ?? [])] : (view === 'created' ? c : e) ?? []
    return queueOf(server ? fetched : seed.filter((d) => inView(d, view)))
  }, [server, seed, view, a, b, c, e])
  const writes = server ? { change: live.change, create: live.create, apply: live.apply, dismiss: live.dismiss, reopen: live.reopen } : seedWrites
  return { drafts, loading: server && lists.some((q) => q.isLoading), server, writes }
}
