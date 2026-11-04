import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { SITES } from '@/data/people'
import { Note } from '@/shared/ui/Layout'

export function HowTab() {
  return (
    <div className="grid items-start gap-5 min-[1081px]:grid-cols-2">
      <Card padded>
        <Label>Sites and the geofence</Label>
        {SITES.map((x) => (
          <DetailRow
            key={x.k}
            padding="8px 0"
            labelClass=""
            label={
              <>
                <b>{x.n}</b>
                <div className="tf-muted text-13">
                  {x.lat}, {x.lng}
                </div>
              </>
            }
            value={<b className="font-mono tabular-nums">{x.radius} m</b>}
          />
        ))}
        <Note top={10}>A check-in outside every radius is marked away from site, not refused.</Note>
      </Card>
      <Card padded>
        <Label>Face check</Label>
        <Note size="body" margin={0}>
          Face check is not available. A punch records the time and, when the device allows it, the location — not who is holding the device.
        </Note>
      </Card>
    </div>
  )
}
