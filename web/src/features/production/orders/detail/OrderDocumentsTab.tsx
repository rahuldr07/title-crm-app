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
          title="Documents in the package"
          actions={
            <>
              <Btn
                variant="outline"
                size="sm"
                onClick={() => notBuilt('Upload', 'somewhere to put the file')}
              >
                Upload file
              </Btn>
              <Btn size="sm" {...blockedBy(locked)} onClick={() => refuse(addDoc(me, orderId))}>
                ＋ Add record by hand
              </Btn>
            </>
          }
        />
        <DataTable
          frame={false}
          noun="documents"
          min={720}
          cols={[
            { l: 'Doc type · book/page', f: 1.1 },
            { l: 'Extraction', w: 150, f: 0 },
            { l: 'Recorded', w: 130, f: 0 },
            { l: 'Instrument no', w: 150, f: 0 },
            { l: 'Image', w: 110, f: 0 },
          ]}
          rows={docs.map((d) => ({
            id: d.id,
            c: d.kind
              ? [
                  { v: d.kind, s: <span className="font-mono tabular-nums">{d.bookPage || 'no book/page'}</span> },
                  extraction(d),
                  { v: d.recorded ? fmtUsDate(d.recorded) : '—', mono: true, sort: recordedSort(d.recorded) },
                  { v: d.instrument || '—', mono: true },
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
                      <Input
                        mono
                        label="Recording date"
                        {...blockedBy(locked)}
                        placeholder="MM/DD/YYYY"
                        value={d.recorded}
                        onChange={(e) => refuse(setDoc(me, orderId, d.id, 'recorded', e.target.value))}
                      />
                    ),
                  },
                  {
                    raw: (
                      <Input
                        mono
                        label="Instrument number"
                        {...blockedBy(locked)}
                        value={d.instrument}
                        onChange={(e) => refuse(setDoc(me, orderId, d.id, 'instrument', e.target.value))}
                      />
                    ),
                  },
                  image(d),
                ],
          }))}
          emptyText="No documents are in the package yet. Add one with ＋ Add record by hand as you read it off the county index."
        />
      </Card>
      {locked ? <Note top={12}>{locked}</Note> : null}
      <Note top={12}>
        An empty row shows <b>no</b> extraction status. A document is only “Verified” once a
        person has confirmed the reading against the image.
      </Note>
    </>
  )
}
