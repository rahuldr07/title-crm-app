import { currentAppearance, pickTheme, setAppearance, THEMES, useThemeId } from '@/shared/lib/appearance'
import { Anchor } from '@/shared/ui/Anchor'
import { PageHead } from '@/shared/ui/PageHead'
import { Select } from '@/shared/ui/Controls'
import { Dialogs, ToastsSection } from './sheet/Overlays'
import { FieldsSection } from './sheet/Fields'
import { Buttons, Colour, Shape, TypeScale } from './sheet/Foundations'
import { Dropdowns, Filters, Lists, Tables } from './sheet/Lists'
import { OrderLists } from './sheet/OrderLists'
import { OrderParts } from './sheet/OrderParts'
import { Pages, People, Progress, States } from './sheet/Showcase'
import { Bands, Kpis7, Messages, StatusTime } from './sheet/Status'

const TOC = [
  ['colour', 'Colour'],
  ['type', 'Type'],
  ['shape', 'Shape'],
  ['buttons', 'Buttons'],
  ['fields', 'Fields'],
  ['status', 'Status & time'],
  ['kpi', 'KPIs'],
  ['bands', 'Page band'],
  ['messages', 'Messages'],
  ['tables', 'Tables'],
  ['filters', 'Filters'],
  ['dropdowns', 'Dropdowns'],
  ['lists', 'Lists'],
  ['dialogs', 'Dialogs'],
  ['toasts', 'Toasts'],
  ['people', 'People'],
  ['progress', 'Progress'],
  ['pages', 'Checklist & paper'],
  ['states', 'Empty & loading'],
  ['order', 'Order page'],
  ['orderlists', 'Orders list'],
] as const

export default function Gallery() {
  const theme = useThemeId()
  return (
    <div className="gal">
      <PageHead
        eyebrow="Design system"
        title="Elements"
        actions={
          <div className="gal-theme">
            <span className="gal-small gal-semi">Theme</span>
            <Select
              label="Theme"
              value={theme}
              onChange={(id) => setAppearance(pickTheme({ ...currentAppearance(), mode: 'day' }, id))}
              options={THEMES.map((t) => [t.id, t.name] as const)}
            />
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
      <Buttons />
      <FieldsSection />
      <StatusTime />
      <Kpis7 />
      <Bands />
      <Messages />
      <Tables />
      <Filters />
      <Dropdowns />
      <Lists />
      <Dialogs />
      <ToastsSection />
      <People />
      <Progress />
      <Pages />
      <States />
      <OrderParts />
      <OrderLists />
    </div>
  )
}
