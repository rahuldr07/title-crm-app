import { PRODUCTS } from '@/data/catalog'
import { feeFor } from '@/features/production/orders/newOrder'
import { TIERS } from '@/domain/assignment/sla'
import { cents, DEFECTS, diverge, emit, money, scaled, type Case } from './lib'

const exact = (amount: string, surcharge: string): string => cents(scaled(amount, 3) + scaled(surcharge, 3), 3)

const CLIENTS = ['MGR', 'CSS', 'NJ', 'Morris James', 'NTC']

export function exportClients(): void {
  const price: Case[] = []
  const amounts = [0.1, 0.285, 1.005, 1.255, 2.675, 8.345, 12.5, 18, 21, 23, 29.99, 34, 48, 99.995]
  for (const fee of amounts)
    for (const tier of TIERS)
      price.push(
        diverge(
          {
            id: `${fee}/${tier.id}`,
            input: { amount: String(fee), tier: tier.id, surcharge: String(tier.up) },
            output: money(feeFor(fee, tier.up)),
          },
          exact(String(fee), String(tier.up)),
          DEFECTS.rounding,
        ),
      )
  emit('clients/price_for', { cases: price })

  const quote: Case[] = []
  for (const client of CLIENTS)
    for (const product of PRODUCTS)
      for (const tier of TIERS)
        quote.push({
          id: `${client}/${product.id}/${tier.id}`,
          input: { client, product: product.id, tier: tier.id, product_fee: String(product.fee), surcharge: String(tier.up) },
          output: money(feeFor(product.fee, tier.up)),
        })
  emit('clients/quote', { cases: quote })
}
