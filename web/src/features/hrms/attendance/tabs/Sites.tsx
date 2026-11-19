import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { SITES } from '@/data/people'
import { Note } from '@/shared/ui/Layout'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { WebLink } from '@/shared/ui/WebLink'

export function Sites() {
  return (
    <SettingsSection title="Sites" sub="A check-in outside every site is marked away, never refused. Sites are fixed on demo data.">
      <List>
        {SITES.map((x) => (
          <ListItem
            key={x.k}
            title={x.n}
            detail={`Within ${x.radius} m`}
            right={
              <WebLink row address={`https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lng}#map=17/${x.lat}/${x.lng}`} about={`${x.n} on a map`}>
                Show on a map
              </WebLink>
            }
          />
        ))}
      </List>
      <Card padded>
        <Note size="body" margin={0}>
          Face check is not available. A punch records time and location, not who holds the device.
        </Note>
      </Card>
    </SettingsSection>
  )
}
