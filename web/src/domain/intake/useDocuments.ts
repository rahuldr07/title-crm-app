import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PRODUCTS } from '@/data/catalog'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useMailHandled } from '@/domain/orders/intakeMail'
import { now } from '@/shared/lib/clock'
import { useBook } from '@/domain/clients/clientBook'
import { partiesOf, workingOn } from '@/domain/orders/orders'
import { fetchOrder } from '@/domain/orders/orders.api'
import { etWall, fieldsOf } from '@/domain/orders/orders.map'
import type { DocSet } from '@/shared/lib/docView'
import { TZ, fmtDT, fmtDate, fmtUsDate, parseIso } from '@/shared/lib/format'
import { fetchDraftDocuments, fetchOrderDocuments, pageImageHref, type Instruction, type IntakeEvent, type OrderDocuments, type WireDraft } from './intake.api'
import type { OrderForm } from './searchForms'
import { docSetOf, joinSets } from './takeIn'
import { useIntakeCaps } from './useIntakeServer'
import { useSeedDrafts } from './useInbox'
import { seedHistory } from './seedHistory'

const loadSeedDocs = () => import('./seedDocs.json').then((m) => m.default as unknown as Record<string, DocSet>)

const useSeedDocs = (on: boolean) => useQuery({ queryKey: ['intake-seed-docs'], queryFn: loadSeedDocs, enabled: on, staleTime: Infinity }).data

export function useDraftDocuments(draft: WireDraft | null): DocSet | null {
  const server = useIntakeCaps().view
  const { account } = useSession()
  const served = useQuery({
    queryKey: ['intake', 'documents', account?.account_id, account?.tenant_id, draft?.id, draft?.reading],
    queryFn: () => fetchDraftDocuments(draft?.id ?? ''),
    enabled: server && !!draft,
    retry: false,
    staleTime: 60_000,
  })
  const seed = useSeedDocs(!server && !!draft)
  const set = useMemo(() => (served.data ? docSetOf(served.data, pageImageHref) : null), [served.data])
  if (!draft) return null
  return server ? set : (seed?.[draft.id] ?? null)
}

const TIER: Record<string, string> = { rush: 'Rush · ', priority: 'Priority · ' }

const due = (o: Order) => `${TIER[o.srv?.tier ?? o.tier ?? ''] ?? ''}due ${fmtDT(o.due)} ${TZ}`

const place = (street: string, state: string, zip: string | null | undefined) => [street, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null

const split = (names: string): string[] => names.split(/\s*;\s*/).filter(Boolean)

const county = (o: Order) => (o.co ? `${o.co}, ${o.st}` : null)

const typed = (text: string | null | undefined): Instruction[] => (text?.trim() ? [{ text: text.trim(), source: null, only_in_email: false, stages: [] }] : [])

const NONE: OrderDocuments = { messages: [], readings: {}, instructions: [], legal_description: null, lender: null, former_names: [], applied_at: null, history: [] }

export function useOrderDocuments(o: Order): { set: DocSet | null; form: OrderForm | null; failed: boolean; history: IntakeEvent[] } {
  const { account } = useSession()
  const uuid = o.srv?.uuid
  const scope = [account?.account_id, account?.tenant_id, uuid]
  const docs = useQuery({ queryKey: ['intake', 'order-documents', ...scope], queryFn: () => fetchOrderDocuments(uuid ?? ''), enabled: !!uuid, retry: false, staleTime: 60_000 })
  const detail = useQuery({ queryKey: ['order', ...scope], queryFn: () => fetchOrder(uuid ?? ''), enabled: !!uuid, retry: false, staleTime: 30_000 })
  const products = useBook().products
  const drafts = useSeedDrafts()
  const handled = useMailHandled()
  const { me } = useSession()
  const seedDocs = useSeedDocs(!uuid)
  return useMemo(() => {
    if (o.srv) {
      const held = docs.data ?? (docs.isError ? NONE : null)
      if (!held || !detail.data) return { set: null, form: null, failed: detail.isError, history: [] }
      const change = detail.data.activity.findLast((e) => e.kind === 'changed' && !!e.data.from_intake)
      const set = held.messages.length ? joinSets(held.messages.map((m) => docSetOf(m, pageImageHref))) : null
      const form: OrderForm = {
        client: o.cl,
        file: o.ref ?? null,
        product: products.find((p) => p.id === o.srv?.productId)?.name ?? o.pr,
        due: due(o),
        address: place([detail.data.property_street, detail.data.property_city].filter(Boolean).join(', '), detail.data.property_state, detail.data.property_zip),
        county: county(o),
        parcel: detail.data.parcel_number,
        sellers: detail.data.sellers,
        buyers: detail.data.buyers,
        readings: held.readings,
        instructions: held.instructions.length ? held.instructions : typed(detail.data.instructions),
        legal_description: held.legal_description,
        lender: held.lender,
        former_names: held.former_names,
        revised: change ? { at: etWall(change.occurred_at), fields: fieldsOf(change) } : null,
        received: `${fmtDT(o.recv)} ${TZ}`,
        effective: detail.data.effective_on ? fmtDate(parseIso(detail.data.effective_on)) : null,
      }
      return { set, form, failed: docs.isError, history: held.history }
    }
    const mine = drafts
      .filter((d) => d.order_number === o.id)
      .sort((a, b) => b.message.received_at.localeCompare(a.message.received_at))
    const latest = mine[0]
    if (!seedDocs) return { set: null, form: null, failed: false, history: [] }
    const sets = mine.flatMap((d) => seedDocs[d.id] ?? [])
    const applied = mine.find((d) => d.applied)
    const parties = partiesOf(o)
    const city = latest?.property_city ?? drafts.find((d) => d.duplicate_of_order_number === o.id)?.property_city
    const form: OrderForm = {
      client: o.cl,
      file: o.ref || latest?.client_file_number || null,
      product: PRODUCTS.find((p) => p.id === o.pr)?.n ?? o.pr,
      due: due(o),
      address: workingOn(o.id).edits.ad ?? place(o.prop.includes(',') || !city ? o.prop : `${o.prop}, ${city}`, o.st, latest?.property_zip),
      county: county(o),
      parcel: parties.parcel || latest?.parcel_number || null,
      sellers: o.seller ? split(o.seller) : (latest?.sellers ?? []),
      buyers: parties.borrower ? split(parties.borrower) : (latest?.buyers ?? []),
      readings: latest?.readings ?? {},
      instructions: latest?.instructions.length ? latest.instructions : typed(o.instr),
      legal_description: parties.legal || latest?.legal_description || null,
      lender: latest?.lender ?? null,
      former_names: latest?.former_names ?? [],
      revised: applied ? { at: new Date(applied.message.received_at), fields: applied.changes.map((c) => c.field) } : null,
      received: `${fmtDT(o.recv)} ${TZ}`,
      effective: parties.effective ? fmtUsDate(parties.effective) : null,
    }
    const history = mine.flatMap((d) => seedHistory(d.id, handled[d.id], me.n, now())).sort((a, b) => a.at.localeCompare(b.at))
    return { set: sets.length ? joinSets(sets) : null, form, failed: false, history }
  }, [o, docs.data, docs.isError, detail.data, detail.isError, products, drafts, seedDocs, handled, me.n])
}
