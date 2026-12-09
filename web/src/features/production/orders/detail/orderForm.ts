import { checkRows, searchRows, typeRows, type OrderForm } from '@/domain/intake/searchForms'
import type { Target } from '@/shared/lib/docView'
import type { OrderParties } from '@/domain/orders/orders'
import { fieldWords } from '@/domain/orders/orders.map'
import { fmtDate, fmtUsDate } from '@/shared/lib/format'

export function spotsOf(form: OrderForm): Target[] {
  const all = [...checkRows(form), ...searchRows(form), ...typeRows(form)].flatMap((r) => (r.target?.document ? [r.target] : []))
  return all.filter((t, i) => all.findIndex((x) => x.key === t.key) === i)
}

type MoreRow = readonly [label: string, value: string | null, empty?: string]

export type MoreRows = Readonly<Partial<Record<'Order' | 'Property' | 'People', readonly MoreRow[]>>>

const text = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null)

export function moreRows(form: OrderForm, parties: OrderParties): MoreRows {
  return {
    Order: [
      ['Effective date', text(form.effective)],
      ['Prior effective date', parties.priorEffective ? fmtUsDate(parties.priorEffective) : null],
      ['Loan amount', text(parties.loanAmount)],
      ['Revised order', form.revised ? `${fmtDate(form.revised.at)}: ${fieldWords(form.revised.fields)}` : null, 'No revision'],
    ],
    Property: [['Vesting', text(parties.vesting)]],
    People: [
      ['Also known as', form.former_names.length ? form.former_names.join(', ') : null, 'None'],
      ['Names run', text(parties.namesRun)],
    ],
  }
}
