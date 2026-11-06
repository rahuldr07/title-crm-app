import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { SITES } from '@/data/people'
import { Note } from '@/shared/ui/Layout'
import { WebLink } from '@/shared/ui/WebLink'

export function Sites() {
  return (
    <div className="mt-4 grid items-start gap-5 min-[1081px]:grid-cols-2">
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
                <div className="text-13">
                  <WebLink address={`https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lng}#map=17/${x.lat}/${x.lng}`} about={`${x.n} on a map`}>
                    Show on a map
                  </WebLink>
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
          Face check is not available. A punch records the time and, when the device allows it, the location, not who is holding the device.
        </Note>
      </Card>
    </div>
  )
}
