import { Suspense, lazy, useEffect, useState } from 'react'
import { useParams, useRouterState } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { useDraftDocuments, useOrderDocuments } from '@/domain/intake/useDocuments'
import { useSeedDrafts } from '@/domain/intake/useInbox'
import { useDraft, useIntakeCaps } from '@/domain/intake/useIntakeServer'
import type { Order } from '@/data/types'
import { maySeeOrder, orderAsEdited, orderById, useOrderState, workingOn } from '@/domain/orders/orders'
import { useOrderBook } from '@/domain/orders/orderBook'
import { useOrderByNumber } from '@/domain/orders/useOrdersServer'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import type { DocSet, Target } from '@/shared/lib/docView'
import { Note } from '@/shared/ui/Layout'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'

const DocViewer = lazy(() => import('@/shared/ui/DocViewer'))
const noop = () => undefined

function Shown({ set, target }: { set: DocSet | null; target: Target | null }) {
  if (!set) return <Note className="p-4">There are no client documents to show here yet.</Note>
  return (
    <div className="flex h-dvh flex-col">
      <Suspense
        fallback={
          <Loading className="p-4">
            <SkeletonLines lines={10} />
          </Loading>
        }
      >
        <DocViewer set={set} target={target} spots={[]} onPoint={noop} />
      </Suspense>
    </div>
  )
}

function OrderSet({ order, target }: { order: Order; target: Target | null }) {
  return <Shown set={useOrderDocuments(order).set} target={target} />
}

function OrderDocs({ id, target }: { id: string; target: Target | null }) {
  const { me } = useSession()
  useOrderState()
  const book = useOrderBook()
  const base = orderById(id)
  const lookup = useOrderByNumber(id, book.server && !base)
  if (!base) return <Note className="p-4">{lookup.loading ? 'Loading the order from the server.' : `Order ${id} could not be found.`}</Note>
  const o = orderAsEdited(base, workingOn(base.id))
  if (!maySeeOrder(me, o)) return <Note className="p-4">{`Order ${id} is not one you work on, so its form is not shown.`}</Note>
  return <OrderSet order={o} target={target} />
}

function DraftDocs({ id, target }: { id: string; target: Target | null }) {
  const server = useIntakeCaps().view
  const fetched = useDraft(id)
  const seed = useSeedDrafts()
  const draft = (server ? fetched.data : seed.find((d) => d.id === id)) ?? null
  const set = useDraftDocuments(draft)
  if (server && fetched.isPending) return <Note className="p-4">Loading the draft from the server.</Note>
  if (!draft) return <Note className="p-4">This draft could not be found.</Note>
  return <Shown set={set} target={target} />
}

export default function FormWindow() {
  const { orderId, draftId } = useParams({ strict: false })
  const path = useRouterState({ select: (s) => s.location.pathname })
  const [target, setTarget] = useState<Target | null>(null)
  const server = useIntakeCaps().view
  useTitlePart('page', "The client's order form")

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('titlecrm.form')
    channel.onmessage = (e: MessageEvent<{ path?: string; target?: Target | null }>) => {
      if (e.data.path === path && e.data.target !== undefined) setTarget(e.data.target)
    }
    channel.postMessage({ ask: path })
    return () => channel.close()
  }, [path])

  return draftId ? (
    <RequireCap cap="all">
      <ServerScreen title="The client's order form" needs={['intake.view']} connected={server} server={<DraftDocs id={draftId} target={target} />} seed={<DraftDocs id={draftId} target={target} />} />
    </RequireCap>
  ) : (
    <OrderDocs id={orderId ?? ''} target={target} />
  )
}
