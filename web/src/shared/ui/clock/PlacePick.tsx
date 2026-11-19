import { PLACES, otherPlace, placeName, type Place } from '@/domain/attendance/place'
import { Btn } from '@/shared/ui/Button'
import { Seg } from '@/shared/ui/Seg'

export function PlacePick({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-13">
      <span aria-hidden>Working from</span>
      <Seg label="Working from" value={value} onChange={onChange} options={PLACES} />
    </span>
  )
}

export function PlaceSwitch({ place, busy, onSwitch }: { place: Place; busy?: boolean; onSwitch: (to: Place) => void }) {
  const to = otherPlace(place)
  return (
    <Btn variant="outline" busy={busy ?? false} onClick={() => onSwitch(to)}>
      {`Switch to ${placeName(to)}`}
    </Btn>
  )
}
