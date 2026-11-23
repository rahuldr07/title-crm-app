import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PRODUCTS } from '@/data/catalog'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useBook } from '@/domain/clients/clientBook'
import { partiesOf } from '@/domain/orders/orders'
import { fetchOrder } from '@/domain/orders/orders.api'
import { etWall, fieldsOf } from '@/domain/orders/orders.map'
import type { DocSet } from '@/shared/lib/docView'
import { TZ, fmtDT } from '@/shared/lib/format'
import { fetchDraftDocuments, fetchOrderDocuments, pageImageHref, type Instruction, type OrderDocuments, type WireDraft } from './intake.api'
import type { OrderForm } from './searchForms'
import { docSetOf, joinSets } from './takeIn'
import { useIntakeCaps } from './useIntakeServer'
import { useSeedDrafts } from './useInbox'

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

const due = (o: Order) => `${o.srv && o.srv.tier !== 'standard' ? `${o.srv.tier === 'rush' ? 'Rush' : 'Priority'} · ` : ''}due ${fmtDT(o.due)} ${TZ}`

const split = (names: string): string[] => names.split(/\s*;\s*/).filter(Boolean)

const county = (o: Order) => (o.co ? `${o.co}, ${o.st}` : null)

const typed = (text: string | null | undefined): Instruction[] => (text?.trim() ? [{ text: text.trim(), source: null, only_in_email: false, stages: [] }] : [])

const NONE: OrderDocuments = { messages: [], readings: {}, instructions: [], legal_description: null, lender: null, former_names: [], applied_at: null }

export function useOrderDocuments(o: Order): { set: DocSet | null; form: OrderForm | null } {
  const { account } = useSession()
  const uuid = o.srv?.uuid
  const scope = [account?.account_id, account?.tenant_id, uuid]
  const docs = useQuery({ queryKey: ['intake', 'order-documents', ...scope], queryFn: () => fetchOrderDocuments(uuid ?? ''), enabled: !!uuid, retry: false, staleTime: 60_000 })
  const detail = useQuery({ queryKey: ['order', ...scope], queryFn: () => fetchOrder(uuid ?? ''), enabled: !!uuid, retry: false, staleTime: 30_000 })
  const products = useBook().products
  const drafts = useSeedDrafts()
  const seedDocs = useSeedDocs(!uuid)
  return useMemo(() => {
    if (o.srv) {
      const held = docs.data ?? (docs.isError ? NONE : null)
      if (!held || !detail.data) return { set: null, form: null }
      const change = detail.data.activity.findLast((e) => e.kind === 'changed' && !!e.data.from_intake)
      const set = held.messages.length ? joinSets(held.messages.map((m) => docSetOf(m, pageImageHref))) : null
      const form: OrderForm = {
        client: o.cl,
        file: o.ref ?? null,
        product: products.find((p) => p.id === o.srv?.productId)?.name ?? o.pr,
        due: due(o),
        address: `${o.prop}, ${o.st}`,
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
      }
      return { set, form }
    }
    const mine = drafts
      .filter((d) => d.order_number === o.id)
      .sort((a, b) => b.message.received_at.localeCompare(a.message.received_at))
    const latest = mine[0]
    if (!seedDocs) return { set: null, form: null }
    const sets = mine.flatMap((d) => seedDocs[d.id] ?? [])
    const applied = mine.find((d) => d.applied)
    const parties = partiesOf(o)
    const form: OrderForm = {
      client: o.cl,
      file: o.ref || latest?.client_file_number || null,
      product: PRODUCTS.find((p) => p.id === o.pr)?.n ?? o.pr,
      due: due(o),
      address: parties.address || null,
      county: county(o),
      parcel: parties.parcel || latest?.parcel_number || null,
      sellers: o.seller ? split(o.seller) : (latest?.sellers ?? []),
      buyers: parties.borrower ? split(parties.borrower) : (latest?.buyers ?? []),
      readings: latest?.readings ?? {},
      instructions: latest?.instructions.length ? latest.instructions : typed(o.instr),
      legal_description: latest?.legal_description ?? null,
      lender: latest?.lender ?? null,
      former_names: latest?.former_names ?? [],
      revised: applied ? { at: new Date(applied.message.received_at), fields: applied.changes.map((c) => c.field) } : null,
    }
    return { set: sets.length ? joinSets(sets) : null, form }
  }, [o, docs.data, docs.isError, detail.data, products, drafts, seedDocs])
}
