import { inBar } from '@/shared/ui/style'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { Select } from '@/shared/ui/Controls'
import { FilterBar } from '@/shared/ui/FilterBar'
import { useVariant } from '@/shared/lib/appearance'

const DAY_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const orders = (n: number) => `${n.toLocaleString()} order${n === 1 ? '' : 's'} received`

export function DayPicker({
  value,
  days,
  onChange,
}: {
  value: string
  days: readonly { dk: string; date: Date; n: number }[]
  onChange: (dk: string) => void
}) {
  const today = iso(now())
  const reference = useVariant() === 'reference'

  const select = (
    <Select
        className={inBar}
        label="Day"
        value={value}
        onChange={onChange}
        options={[
          ...(value === 'all' || days.some((d) => d.dk === value) ? [] : [[value, `${fmtDate(parseIso(value))} · no orders received`] as const]),
          ...days.map(
            (d) => [d.dk, `${d.dk === today ? 'Today' : DAY_LABEL[d.date.getDay()]}, ${fmtDate(d.date)} · ${orders(d.n)}`] as const,
          ),
          ['all', `All ${days.length} days · ${orders(days.reduce((a, d) => a + d.n, 0))}`] as const,
        ]}
      />
  )
  return reference ? select : <FilterBar label="Period" facets={<>{select}</>} />
}
