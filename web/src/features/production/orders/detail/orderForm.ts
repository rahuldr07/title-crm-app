import { checkRows, searchRows, typeRows, type OrderForm } from '@/domain/intake/searchForms'
import type { Target } from '@/shared/lib/docView'

export function spotsOf(form: OrderForm): Target[] {
  const all = [...checkRows(form), ...searchRows(form), ...typeRows(form)].flatMap((r) => (r.target?.document ? [r.target] : []))
  return all.filter((t, i) => all.findIndex((x) => x.key === t.key) === i)
}

