import { PLACES, type Place } from '@/domain/attendance/place'
import { Seg } from '@/shared/ui/Seg'

export function PlacePick({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-13">
      <span aria-hidden>Working from</span>
      <Seg label="Working from" value={value} onChange={onChange} options={PLACES} />
    </span>
  )
}
