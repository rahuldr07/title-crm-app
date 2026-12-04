import { checkRows, searchRows, typeRows, type OrderForm } from '@/domain/intake/searchForms'
import { LABELS, WIRES, targetOf, type FieldKey } from '@/domain/intake/takeIn'
import type { WireOrderDetail } from '@/domain/orders/orders.api'
import { etWall, fieldsOf } from '@/domain/orders/orders.map'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { TZ, fmtDT, fmtDate, parseIso } from '@/shared/lib/format'

export function spotsOf(form: OrderForm): Target[] {
  const all = [...checkRows(form), ...searchRows(form), ...typeRows(form)].flatMap((r) => (r.target?.document ? [r.target] : []))
  return all.filter((t, i) => all.findIndex((x) => x.key === t.key) === i)
}

interface Line {
  key: string
  label: string
  value: string | null
  target: Target | null
  changed: boolean
  left: boolean
}

export const common = (tags: string[]): string | null => {
  const count = new Map<string, number>()
  for (const t of tags) count.set(t, (count.get(t) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export function detailLines(form: OrderForm | null, detail: WireOrderDetail | null, place: string, set: DocSet | null) {
  const rows = form ? checkRows(form) : []
  const edited = new Set<string>()
  for (const e of [...(detail?.activity ?? [])].filter((x) => x.kind === 'changed').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)))
    for (const w of fieldsOf(e)) {
      if (e.data.from_intake) edited.delete(w)
      else edited.add(w)
    }
  const make = (key: string, label: string, f: string | null, d: string | null | undefined, wires: readonly string[], target: Target | null = null): Line => {
    const changed = wires.some((w) => edited.has(w))
    return { key, label, value: (changed ? d : d || f) || null, target: changed ? null : target, changed, left: false }
  }
  const read = (key: FieldKey, d: string | null | undefined, label = LABELS[key]): Line => {
    const r = rows.find((x) => x.key === key)
    const line = make(key, label, r?.values[0]?.text ?? null, d, WIRES[key], r?.target ?? null)
    return { ...line, left: !line.value && !line.changed && !!form && WIRES[key].some((w) => form.readings[w]?.state === 'left_for_searcher') }
  }
  const people = (list: readonly string[] | undefined) => list?.join('; ') || null
  const groups: { title: string; lines: Line[] }[] = [
    {
      title: 'Order',
      lines: [
        read('client', detail?.client_name),
        read('file', detail?.client_file_number),
        read('product', detail?.product_name),
        make('received', 'Received', form?.received ?? null, detail ? `${fmtDT(etWall(detail.received_at))} ${TZ}` : null, []),
        make('effective', 'Effective date', form?.effective ?? null, detail?.effective_on ? fmtDate(parseIso(detail.effective_on)) : null, ['effective_on']),
      ],
    },
    {
      title: 'Property',
      lines: [
        read('address', detail && [[detail.property_street, detail.property_city].filter(Boolean).join(', '), [detail.property_state, detail.property_zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')),
        read('county', place),
        read('parcel', detail?.parcel_number),
        read('legal', null),
      ],
    },
    { title: 'People', lines: [read('buyers', people(detail?.buyers), 'Buyers'), read('sellers', people(detail?.sellers), 'Sellers'), read('lender', null)] },
  ]
  const source = common(groups.flatMap((g) => g.lines.flatMap((l) => tagOf(l.target, set) ?? [])))
  const changedInstructions = edited.has('instructions')
  const instructions =
    form && !changedInstructions
      ? form.instructions.map((ins, i) => ({ ...ins, target: targetOf(`instruction-${i}`, 'This instruction', ins.source), changed: false }))
      : detail?.instructions
        ? [{ text: detail.instructions, only_in_email: false, target: null, changed: changedInstructions }]
        : []
  const first = groups.flatMap((g) => g.lines).find((l) => source && tagOf(l.target, set) === source)
  return { groups, instructions, changedInstructions, source, first: first?.target ?? null }
}
