import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { ProductForm } from '@/features/configure/company/forms/ProductForm'
import type { WireProduct } from '@/domain/clients/clients.api'
import { blockedBy } from '@/shared/lib/buttonProps'

export function ProductsCard() {
  const { products, caps } = useBook()
  const { openModal, closeModal, toast } = useUi()
  const writes = useBookWrites()
  const [fault, refuse] = useRefusal()

  const edit = (product?: WireProduct) =>
    openModal({
      title: product ? `Rename ${product.code}` : 'Add a product',
      body: (
        <ProductForm
          product={product}
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
        />
      ),
    })

  const toggle = async (p: WireProduct) => {
    const refused =
      bookRefusal('manageClients', 'clients.manage', 'Changing a product') ?? (await writes.setProductActive(p.id, !p.active))
    refuse(refused)
    if (!refused) toast(`${p.code} ${p.active ? 'switched off' : 'switched on'}`)
  }

  return (
    <Card top={16}>
      <Fault text={fault} />
      <CardHead
        title="Products"
        actions={
          <Btn size="sm" {...blockedBy(bookRefusal('manageClients', 'clients.manage', 'Changing a product'))} onClick={() => edit()}>
            ＋ Add product
          </Btn>
        }
      />
      <DataTable
        frame={false}
        noun="products"
        min={520}
        cols={[
          { l: 'Code', w: 110, f: 0 },
          { l: 'Name' },
          { l: 'Status', w: 100, f: 0 },
          { l: '', w: 170, f: 0, sort: false },
        ]}
        rows={products.map((p) => ({
          id: p.id,
          c: [
            { v: p.code, mono: true },
            { v: p.name },
            { v: p.active ? 'Active' : 'Inactive', chip: p.active ? 'v' : 'n' },
            {
              raw: (
                <>
                  <Btn variant="outline" size="sm" disabled={!caps.manageClients} why="Changing a product needs the “clients.manage” capability. Ask an admin to grant it." onClick={() => edit(p)}>
                    Rename
                  </Btn>{' '}
                  <Btn variant="outline" size="sm" disabled={!caps.manageClients} why="Changing a product needs the “clients.manage” capability. Ask an admin to grant it." onClick={() => void toggle(p)}>
                    {p.active ? 'Switch off' : 'Switch on'}
                  </Btn>
                </>
              ),
            },
          ],
        }))}
        emptyText="No products yet. Add one so a rate card and a turnaround rule can name it."
      />
    </Card>
  )
}
