import { currentAppearance, pickTheme, setAppearance, THEMES, useAppearance, useThemeId } from '@/shared/lib/appearance'
import { Anchor } from '@/shared/ui/Anchor'
import { PageHead } from '@/shared/ui/PageHead'
import { Select } from '@/shared/ui/Controls'
import { Seg } from '@/shared/ui/Tabs'
import { Charts } from './sheet/Charts'
import { FieldsSection, Forms } from './sheet/Fields'
import { Buttons, Colour, Shape, TypeScale } from './sheet/Foundations'
import { Tables } from './sheet/Lists'
import { OrderParts } from './sheet/OrderParts'
import { Overlays } from './sheet/Overlays'
import { SettingsPieces } from './sheet/Settings'
import { Cards, People } from './sheet/Showcase'
import { Heads, Messages, Pills, TabsSegs } from './sheet/Status'
import { WorkPieces } from './sheet/Work'

const TOC = [
  ['colour', 'Colour'],
  ['type', 'Type'],
  ['shape', 'Shape'],
  ['head', 'Page head'],
  ['buttons', 'Buttons'],
  ['pills', 'Pills and chips'],
  ['tabs', 'Tabs and segments'],
  ['fields', 'Fields'],
  ['forms', 'Forms'],
  ['cards', 'Cards and facts'],
  ['messages', 'Messages'],
  ['overlays', 'Overlays'],
  ['people', 'People'],
  ['work', 'Work'],
  ['desk', 'Desk and requests'],
  ['charts', 'Charts'],
  ['settings', 'Settings'],
  ['tables', 'Tables'],
] as const

export default function Gallery() {
  const theme = useThemeId()
  const { text, density } = useAppearance()
  return (
    <div className="gal">
      <PageHead
        eyebrow="Design system"
        title="Components"
        sub="Every shared piece, in every state, drawn only with tokens. Switch theme, text size and density here; nothing below has a colour of its own."
        actions={
          <div className="gal-head">
            <Select label="Theme" value={theme} onChange={(id) => setAppearance(pickTheme({ ...currentAppearance(), mode: 'day' }, id))} options={THEMES.map((t) => [t.id, t.name] as const)} />
            <Seg label="Text" value={text} onChange={(v) => setAppearance({ text: v })} options={[['normal', 'Normal'], ['large', 'Large']]} />
            <Seg label="Density" value={density} onChange={(v) => setAppearance({ density: v })} options={[['comfortable', 'Comfortable'], ['compact', 'Compact']]} />
          </div>
        }
      />
      <nav className="gal-toc" aria-label="Sections">
        {TOC.map(([id, label]) => (
          <Anchor
            key={id}
            href={`#${id}`}
            onClick={(e) => {
              e.preventDefault()
              document.getElementById(id)?.scrollIntoView()
            }}
          >
            {label}
          </Anchor>
        ))}
      </nav>
      <Colour />
      <TypeScale />
      <Shape />
      <Heads />
      <Buttons />
      <Pills />
      <TabsSegs />
      <FieldsSection />
      <Forms />
      <Cards />
      <Messages />
      <Overlays />
      <People />
      <OrderParts />
      <WorkPieces />
      <Charts />
      <SettingsPieces />
      <Tables />
    </div>
  )
}
