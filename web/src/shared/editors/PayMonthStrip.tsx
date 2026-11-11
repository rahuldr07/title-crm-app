import { Pill } from '@/shared/ui/Button'
import { FilterBar } from '@/shared/ui/FilterBar'
import { PAYMONTHS } from '@/data/hrms'
import { runIn, runStateOf, useRuns } from '@/domain/payroll/payruns'
import { useSelectedInView } from '@/shared/hooks/useSelectedInView'

export function PayMonthStrip({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const runs = useRuns()
  const strip = useSelectedInView<HTMLDivElement>(month)
  return (
    <div ref={strip}>
      <FilterBar
        label="Payroll month"
        compact
        views={PAYMONTHS.map((m) => (
          <Pill key={m} on={month === m} onClick={() => onChange(m)}>
            {m} <span className="font-normal">· {runStateOf(runIn(runs, m).state)[0]}</span>
          </Pill>
        ))}
      />
    </div>
  )
}
