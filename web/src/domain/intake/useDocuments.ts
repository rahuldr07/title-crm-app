import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PRODUCTS } from '@/data/catalog'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useBook } from '@/domain/clients/clientBook'
import { partiesOf } from '@/domain/orders/orders'
import { fetchOrder } from '@/domain/orders/orders.api'
import type { DocSet } from '@/shared/lib/docView'
import { TZ, fmtDT } from '@/shared/lib/format'
import { fetchDraftDocuments, fetchOrderDocuments, pageImageHref, type WireDraft } from './intake.api'
import type { OrderForm } from './searchForms'
import { SEED_FORM_DRAFT, SEED_FORM_ORDER } from './seedDrafts'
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

const county = (o: Order) => (o.co ? `${o.co}, ${o.st}` : null)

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
      const held = docs.data
      if (!held) return { set: null, form: null }
      const set = held.messages.length ? joinSets(held.messages.map((m) => docSetOf(m, pageImageHref))) : null
      const form: OrderForm = {
        client: o.cl,
        file: o.ref ?? null,
        product: products.find((p) => p.id === o.srv?.productId)?.name ?? o.pr,
        due: due(o),
        address: `${o.prop}, ${o.st}`,
        county: county(o),
        parcel: detail.data?.parcel_number ?? null,
        sellers: detail.data?.sellers ?? [],
        buyers: detail.data?.buyers ?? [],
        readings: held.readings,
        instructions: held.instructions,
        legal_description: held.legal_description,
        lender: held.lender,
        former_names: held.former_names,
      }
      return { set, form }
    }
    const mine = drafts
      .filter((d) => d.order_number === o.id || (o.id === SEED_FORM_ORDER && d.id === SEED_FORM_DRAFT))
      .sort((a, b) => b.message.received_at.localeCompare(a.message.received_at))
    const latest = mine[0]
    if (!latest) return { set: null, form: null }
    const sets = seedDocs ? mine.flatMap((d) => seedDocs[d.id] ?? []) : []
    const parties = partiesOf(o)
    const form: OrderForm = {
      client: o.cl,
      file: o.ref || latest.client_file_number,
      product: PRODUCTS.find((p) => p.id === o.pr)?.n ?? o.pr,
      due: due(o),
      address: parties.address || null,
      county: county(o),
      parcel: parties.parcel || latest.parcel_number,
      sellers: o.seller ? [o.seller] : latest.sellers,
      buyers: parties.borrower ? [parties.borrower] : latest.buyers,
      readings: latest.readings,
      instructions: latest.instructions,
      legal_description: latest.legal_description,
      lender: latest.lender,
      former_names: latest.former_names,
    }
    return { set: sets.length ? joinSets(sets) : null, form }
  }, [o, docs.data, detail.data, products, drafts, seedDocs])
}
