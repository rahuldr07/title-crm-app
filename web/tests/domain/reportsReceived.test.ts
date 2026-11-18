import { describe, expect, it } from 'vitest'
import { quietClients } from '@/features/insight/reports/day/intake'
import { clientFigures } from '@/domain/invoices/billing'
import { invoicesNow } from '@/domain/invoices/invoices'
import { currentClients } from '@/domain/company/clients'
import { outlierNote, rangeCoverage, teamSummary } from '@/features/insight/reports/quality/qcStats'
import { loadDeliveries } from '@/data/deliveries'
import { loadQcLog } from '@/data/quality'
import { SCALE } from '@/data/workflow'
import { seedEntry } from '@/domain/quality/quality.map'
import { inRange, resolveRange } from '@/shared/lib/range'

describe('clients on the books who sent nothing', () => {
  it('counts each one’s orders from the register and its invoices, as the client page does, not the seed total', () => {
    const books = currentClients()
    const invoices = invoicesNow()
    const quiet = quietClients(books, ['MGR'], invoices)
    expect(quiet.map((x) => x.n)).not.toContain('MGR')
    expect(quiet).toHaveLength(books.length - 1)
    for (const x of quiet) expect(x.orders).toBe(clientFigures({ n: x.n }, invoices).orders)
    const css = quiet.find((x) => x.n === 'CSS')
    expect(css?.orders).not.toBe(books.find((b) => b.n === 'CSS')?.orders)
  })
})

describe('the coverage How scoring works quotes', () => {
  it('is the rated share of the chosen range, the same figure the scores banner shows', async () => {
    const dels = await loadDeliveries()
    const log = (await loadQcLog()).map((r) => seedEntry(r, SCALE))
    const r = resolveRange({ preset: '30' })
    const shown = teamSummary(dels.filter((x) => inRange(x.d, r)), log.filter((x) => inRange(x.d, r)))
    const quoted = rangeCoverage(dels, log, { preset: '30' })
    expect(quoted.cover).toBe(shown.cover)
    expect(quoted.label).toBe('last 30 days')
  })
})

describe('who sits below on Quality', () => {
  const work = (vsPeers: number, ratio: number) => ({ vsPeers, ratio }) as never
  it('lists them as a sentence and keeps someone within budget apart, as their standing does', () => {
    const people = [
      { n: 'Asha P', tw: work(-12, 1.3) },
      { n: 'Ashok S', tw: work(-6, 0.78) },
      { n: 'Devendra N', tw: work(-9, 1.1) },
      { n: 'Kavya R', tw: work(-8, 1.2) },
      { n: 'Uma Sankar', tw: work(2, 0.9) },
    ]
    expect(outlierNote(people)).toBe('Asha P, Devendra N and Kavya R sit meaningfully below and over budget; Ashok S is below on hit rate but within budget.')
    expect(outlierNote([{ n: 'Uma Sankar', tw: work(2, 0.9) }])).toBe('nobody sits meaningfully below and over budget.')
  })
})
