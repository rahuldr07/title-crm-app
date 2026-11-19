import { PRODUCTS } from '@/data/catalog'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { money } from '@/shared/lib/format'
import { priceFor, standardPrice, useClientPrices } from '@/domain/clients/clientPrices'
import type { Client } from '@/data/types'
import { PriceForm } from './PriceForm'

export function ClientPrices({ client: c }: { client: Client }) {
  const prices = useClientPrices()
  const { openModal, closeModal, toast } = useUi()
  const own = PRODUCTS.filter((p) => priceFor(c.n, p.id, prices) !== standardPrice(p.id)).length
  const edit = (pr: string) => {
    const product = PRODUCTS.find((p) => p.id === pr)
    if (!product) return
    openModal({
      title: `Price ${product.n} for ${c.n}`,
      body: (
        <PriceForm
          client={c.n}
          product={product}
          onCancel={closeModal}
          onDone={(text) => {
            closeModal()
            toast({ title: 'Price saved', rec: c.n, text })
          }}
        />
      ),
    })
  }
  return (
    <section aria-labelledby="cl-prices" className="min-w-0">
      <SectionHead id="cl-prices">What {c.n} pays per order</SectionHead>
      <Note margin="0 0 12px">
        {own ? `${own} at an agreed price. ` : ''}New orders take a new price; orders already in keep theirs. Rush and priority add their surcharge on top.
      </Note>
      <Card>
      <DataTable
        frame={false}
        noun="products"
        paged={false}
        min={520}
        cols={[
          { l: 'Product', f: 1.6 },
          { l: 'Standard', w: 100, f: 0, num: true },
          { l: `${c.n} pays`, w: 110, f: 0, num: true },
          { l: '', w: 90, f: 0, pin: 'end', sort: false },
        ]}
        rows={PRODUCTS.map((p) => {
          const theirs = priceFor(c.n, p.id, prices)
          const std = standardPrice(p.id)
          return {
            id: p.id,
            c: [
              { v: `${p.n} (${p.id})`, sort: p.n },
              { v: money(std), mono: true, sort: std },
              { v: theirs === std ? 'standard' : money(theirs), mono: true, tone: theirs === std ? undefined : 'ok', sort: theirs },
              {
                v: '',
                raw: (
                  <Btn size="sm" variant="outline" onClick={() => edit(p.id)}>
                    Change
                  </Btn>
                ),
              },
            ],
          }
        })}
        emptyText="There are no products in the catalogue."
      />
      </Card>
    </section>
  )
}
