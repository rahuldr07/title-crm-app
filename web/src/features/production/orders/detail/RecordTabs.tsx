import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Input } from '@/shared/ui/Input'
import { Select } from '@/shared/ui/Controls'
import { DataTable } from '@/shared/ui/DataTable'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtUsDate, parseUsDate } from '@/shared/lib/format'
import type { ServerOrder } from '@/data/types'
import { whoName } from '@/domain/people/roster'
import { addDoc, setDoc } from '@/domain/orders/orderWrites'
import type { OrderActor, OrderDoc } from '@/domain/orders/orders'
import { FixedBox } from './FixedBox'

const DOC_KINDS = ['Deed', 'Mortgage', 'Assignment', 'Judgment', 'Tax', 'Plat']

const RATED = ['search', 'typing'] as const

export function PricingTab({ fee, total }: { fee: { fee: string; sum: string } | null; total: string }) {
  return (
    <Card>
      <CardHead title="Pricing" />
      <CardBody>
        <Fields>
          <Field label="Search fee" as="text">
            <FixedBox>
              <span className="font-mono tabular-nums">{fee ? fee.fee : 'Not priced'}</span>
            </FixedBox>
          </Field>
          <Field label="Copy cost" as="text">
            <FixedBox>
              <span data-charge="" className="font-mono tabular-nums">{total}</span>
            </FixedBox>
          </Field>
          <Field label="Total" as="text">
            <FixedBox>
              <b className="font-mono tabular-nums">{fee ? fee.sum : total}</b>
            </FixedBox>
          </Field>
        </Fields>
        <Note top={12}>Copy cost is every charge recorded under Credit card.</Note>
      </CardBody>
    </Card>
  )
}

export function QualityTab({ srv, title, rated }: { srv: ServerOrder; title: (key: string) => string; rated: Partial<Record<'search' | 'typing', { score: number; by: string }>> | undefined }) {
  const rows = RATED.flatMap((key) => {
    const s = srv.stages.find((x) => x.stage === key)
    if (!s) return []
    const worker = s.finishedBy ?? s.assignee
    return [{ key, who: s.assigneeName ?? (worker ? whoName(worker) : 'Nobody yet'), r: rated?.[key] }]
  })
  return (
    <Card>
      <CardHead title="QC rating" />
      <CardBody>
        {rows.length ? (
          <ul className="m-0 grid list-none gap-2 p-0" aria-label="Rated stages">
            {rows.map((x) => (
              <li key={x.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-ctl border border-border bg-card px-3.5 py-3">
                <b className="min-w-0 wrap-anywhere">{x.who}</b>
                <Chip>{title(x.key)}</Chip>
                <span className="ml-auto text-13">{x.r ? <>Rated <b className="font-mono tabular-nums">{x.r.score}</b> by {x.r.by}</> : 'Not rated yet'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-13">This order has no stage that is rated.</p>
        )}
        <Note top={12}>A stage is rated by whoever holds its QC stage, from the panel at the top of the order.</Note>
      </CardBody>
    </Card>
  )
}

export function DocumentsTab({ me, orderId, docs, locked, server, onRefuse, fold = false }: { me: OrderActor; orderId: string; docs: readonly OrderDoc[]; locked: string | null; server: boolean; onRefuse: (why: string | null) => void; fold?: boolean }) {
  const notBuilt = useNotBuilt()
  if (server) {
    return (
      <Card>
        <CardHead title="Documents" />
        <CardBody>
          <Note margin={0}>The server does not keep recorded documents yet. The client’s order form is under Order form at the top.</Note>
        </CardBody>
      </Card>
    )
  }
  const edit = (d: OrderDoc, key: 'kind' | 'recorded' | 'bookPage' | 'instrument', v: string) => onRefuse(setDoc(me, orderId, d.id, key, v))
  const typed = (d: OrderDoc, key: 'recorded' | 'bookPage' | 'instrument', label: string, placeholder: string) =>
    locked ? { v: d[key] ? (key === 'recorded' ? fmtUsDate(d[key]) : d[key]) : '—', mono: true, ...(key === 'recorded' && d.recorded ? { sort: parseUsDate(d.recorded).getTime() } : {}) } : { raw: <Input mono label={label} placeholder={placeholder} value={d[key]} onChange={(e) => edit(d, key, e.target.value)} /> }
  return (
    <Card {...(fold ? { id: 'documents', collapsible: true, defaultOpen: false } : {})}>
      <CardHead
        title={fold && docs.length ? `Documents · ${docs.length}` : 'Documents'}
        actions={
          <Btn size="sm" variant="outline" {...blockedBy(locked)} onClick={() => onRefuse(addDoc(me, orderId))}>
            Add document
          </Btn>
        }
      />
      <DataTable
        frame={false}
        noun="documents"
        mobile="cards"
        emptyText={fold ? 'No documents yet. Add one by hand.' : 'No documents yet. Add document records one by hand.'}
        cols={[
          { l: 'Type', f: 1.2, card: 'primary' },
          { l: 'Rec date', w: 130, card: 'secondary' },
          { l: 'Book/page', w: 130, card: 'secondary' },
          { l: 'Instr no.', w: 150 },
          { l: 'Image', w: 100, sort: false },
          { l: 'OCR status', w: 140 },
        ]}
        rows={docs.map((d) => ({
          id: d.id,
          c: [
            d.kind
              ? { v: d.kind }
              : { raw: <Select<string> label="Document type" {...blockedBy(locked)} value="" onChange={(v) => edit(d, 'kind', v)} options={[['', 'Choose a type'], ...DOC_KINDS.map((k) => [k, k] as const)]} /> },
            typed(d, 'recorded', 'Recording date', 'MM/DD/YYYY'),
            typed(d, 'bookPage', 'Book and page', 'Book/page'),
            typed(d, 'instrument', 'Instrument number', 'Instr no.'),
            d.image
              ? { raw: <Btn variant="outline" size="sm" onClick={() => notBuilt('Opening the scan', 'the original document files')}>View</Btn> }
              : { v: 'No image' },
            d.extraction === 'verified' ? { v: 'Verified', chip: 'v' as const } : d.extraction === 'review' ? { v: 'Needs review', chip: 'r' as const } : { v: '—' },
          ],
        }))}
      />
      {locked ? (
        <CardBody>
          <Note margin={0}>{locked}</Note>
        </CardBody>
      ) : null}
    </Card>
  )
}
