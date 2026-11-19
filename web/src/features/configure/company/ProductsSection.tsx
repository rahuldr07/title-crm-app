import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { DataTable } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { ProductForm } from '@/features/configure/company/forms/ProductForm'
import type { WireProduct } from '@/domain/clients/clients.api'
import { blockedBy } from '@/shared/lib/buttonProps'

function Products() {
  const { products } = useBook()
  const { openModal, closeModal, toast } = useUi()
  const writes = useBookWrites()
  const gate = blockedBy(bookRefusal('manageClients', 'clients.manage', 'Changing a product'))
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
    if (!refused) toast({ title: p.active ? 'Product switched off' : 'Product switched on', rec: p.code })
  }

  return (
    <SettingsSection
      title={`${products.length} product${products.length === 1 ? '' : 's'}`}
      actions={
        <Btn size="sm" {...gate} onClick={() => edit()}>
          ＋ Add product
        </Btn>
      }
    >
      <Fault text={fault} />
      <Card>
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
                    <Btn variant="outline" size="sm" {...gate} onClick={() => edit(p)}>
                      Rename
                    </Btn>{' '}
                    <Btn variant="outline" size="sm" {...gate} onClick={() => void toggle(p)}>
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
    </SettingsSection>
  )
}

function ProductsGate() {
  const { server, caps } = useBook()
  if (!server)
    return (
      <Banner tone="info" title="Products are fixed on demo data">
        They can be changed once the company is on the server.
      </Banner>
    )
  if (!caps.viewClients)
    return (
      <Banner tone="warning" title="The products could not be read from the server">
        Your account cannot view clients and products. Ask a company admin for access if you need it.
      </Banner>
    )
  return <Products />
}

export default function ProductsSection() {
  return (
    <RequireCap cap="people">
      <ProductsGate />
    </RequireCap>
  )
}
