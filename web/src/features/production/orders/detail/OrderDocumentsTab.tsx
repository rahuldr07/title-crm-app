import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Btn } from '@/shared/ui/Button'
import { Input, Select } from '@/shared/ui/Controls'
import { Card, CardHead } from '@/shared/ui/Card'
import type { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { type OrderDoc } from '@/domain/orders/orders'
import { addDoc, setDoc } from '@/domain/orders/orderWrites'
import { DataTable } from '@/shared/ui/DataTable'
import { useSession } from '@/domain/auth/SessionProvider'
import { fmtUsDate } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'
import { recordedSort } from './orderDetail'
import { blockedBy } from '@/shared/lib/buttonProps'

const DOC_KINDS = ['Deed', 'Mortgage', 'Assignment', 'Judgment', 'Tax', 'Plat']

interface Props {
  orderId: string
  docs: readonly OrderDoc[]
  notBuilt: ReturnType<typeof useNotBuilt>
  locked: string | null
}

export function OrderDocumentsTab({ orderId, docs, notBuilt, locked }: Props) {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const image = (d: OrderDoc) => ({
    raw: d.image ? (
      <Btn variant="outline" size="sm" onClick={() => notBuilt('Opening the scan', 'the original document files')}>
        View
      </Btn>
    ) : (
      <span className="tf-muted text-13">
        no image
      </span>
    ),
    sort: d.image ? 0 : 1,
  })
  const extraction = (d: OrderDoc) =>
    d.extraction === 'verified'
      ? { v: 'Verified', chip: 'v' as const }
      : d.extraction === 'review'
        ? { v: 'Needs review', chip: 'r' as const }
        : {
            raw: (
              <span className="tf-muted text-13">
                —
              </span>
            ),
          }
  return (
    <>
      <Fault text={fault} />
      <Card>
        <CardHead
          title="Documents"
          actions={
            <>
              <Btn
                variant="outline"
                size="sm"
                onClick={() => notBuilt('Upload', 'somewhere to put the file')}
              >
                Upload
              </Btn>
              <Btn size="sm" {...blockedBy(locked)} onClick={() => refuse(addDoc(me, orderId))}>
                ＋ Add by hand
              </Btn>
            </>
          }
        />
        <DataTable
          frame={false}
          noun="documents"
          min={560}
          cols={[
            { l: 'Doc type · book/page', f: 1.1 },
            { l: 'Extraction', w: 130, f: 0 },
            { l: 'Recorded · instrument', w: 170, f: 0 },
            { l: 'Image', w: 90, f: 0 },
          ]}
          rows={docs.map((d) => ({
            id: d.id,
            c: d.kind
              ? [
                  { v: d.kind, s: <span className="font-mono tabular-nums">{d.bookPage || 'no book/page'}</span> },
                  extraction(d),
                  { v: d.recorded ? fmtUsDate(d.recorded) : '—', s: <span className="font-mono tabular-nums">{d.instrument || 'no instrument no'}</span>, mono: true, sort: recordedSort(d.recorded) },
                  image(d),
                ]
              : [
                  {
                    raw: (
                      <div className="grid gap-2">
                        <Select<string>
                          label="Document type"
                          {...blockedBy(locked)}
                          value=""
                          onChange={(v) => refuse(setDoc(me, orderId, d.id, 'kind', v))}
                          options={[['', 'Choose a type'], ...DOC_KINDS.map((k) => [k, k] as const)]}
                        />
                        <Input
                          mono
                          label="Book and page"
                          placeholder="Book/page"
                          {...blockedBy(locked)}
                          value={d.bookPage}
                          onChange={(e) => refuse(setDoc(me, orderId, d.id, 'bookPage', e.target.value))}
                        />
                      </div>
                    ),
                  },
                  extraction(d),
                  {
                    raw: (
                      <div className="grid gap-2">
                        <Input
                          mono
                          label="Recording date"
                          {...blockedBy(locked)}
                          placeholder="MM/DD/YYYY"
                          value={d.recorded}
                          onChange={(e) => refuse(setDoc(me, orderId, d.id, 'recorded', e.target.value))}
                        />
                        <Input
                          mono
                          label="Instrument number"
                          placeholder="Instrument no"
                          {...blockedBy(locked)}
                          value={d.instrument}
                          onChange={(e) => refuse(setDoc(me, orderId, d.id, 'instrument', e.target.value))}
                        />
                      </div>
                    ),
                  },
                  image(d),
                ],
          }))}
          emptyText="No documents yet."
        />
      </Card>
      {locked ? <Note top={12}>{locked}</Note> : null}
    </>
  )
}
