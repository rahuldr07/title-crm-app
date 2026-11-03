import { Assumption } from '@/shared/ui/Banner'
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
        <Label>Face recognition</Label>
        <Assumption title="Not built, and not something to fake">
          A browser can ask where a device is, and that is real above. It cannot tell you{' '}
          <b>whose face</b> this is without a camera, a model and somewhere to keep a biometric
          template. Biometrics are also a different legal category from a punch time — under India’s
          data protection law they need explicit consent, a stated purpose and a retention limit.{' '}
          <b>This is worth building properly with someone who knows that Act, or buying from a vendor
          who has.</b> A mock here would suggest a control that does not exist.
        </Assumption>
      </Card>
    </div>
  )
}
