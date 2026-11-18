import { QC_DAYS } from '@/data/quality'
import { fmtDate, isDate, iso, TZ } from '@/shared/lib/format'
import {
  RANGE_PRESETS,
  rangeFloor,
  resolveRange,
  setPreset,
  setRangeEnd,
  type RangeState,
} from '@/shared/lib/range'
import { now } from '@/shared/lib/clock'
import { Pill } from './Button'
import { DatePicker, type Zone } from './DatePicker'
import { Field } from './Form'
import { FilterBar } from './FilterBar'

export function RangeBar({
  id,
  value,
  onChange,
  note,
  showCustom = true,
  zone = TZ,
}: {
  id: string
  value: RangeState
  onChange: (next: RangeState) => void
  note?: string
  showCustom?: boolean
  zone?: Zone
}) {
  const r = resolveRange(value)
  const lo = rangeFloor()
  const hi = now()

  return (
    <>
      <FilterBar
        label="Date range"
        summary={
          <>
            <span className="font-semibold tabular-nums">{fmtDate(r.from)}</span> to <span className="font-semibold tabular-nums">{fmtDate(r.to)}</span>{note ? ` · ${note}` : ''} · history goes back {QC_DAYS} days
          </>
        }
        facets={<>
        {RANGE_PRESETS.map(([key, label]) => (
          <Pill key={key} on={r.preset === key} onClick={() => onChange(setPreset(value, key))}>
            {label}
          </Pill>
        ))}
        {showCustom ? (
          <>
            <Pill on={r.preset === 'custom'} onClick={() => onChange(setPreset(value, 'custom'))}>
              Custom
            </Pill>
            {r.preset === 'custom' ? <>
              <Field layout="bare" label="From" id={`${id}f`} className="text-13">
                <DatePicker
                  bar
                  field
                  zone={zone}
                  className="w-45"
                  value={r.from}
                  min={lo}
                  max={hi}
                  onChange={(d) => isDate(d) && onChange(setRangeEnd(value, 'from', iso(d)))}
                />
              </Field>
              <Field layout="bare" label="to" id={`${id}t`} className="text-13">
                <DatePicker
                  bar
                  field
                  zone={zone}
                  className="w-45"
                  value={r.to}
                  min={lo}
                  max={hi}
                  onChange={(d) => isDate(d) && onChange(setRangeEnd(value, 'to', iso(d)))}
                />
              </Field>
            </> : null}
          </>
        ) : null}
      </>} />
    </>
  )
}
