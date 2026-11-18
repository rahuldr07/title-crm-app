import { useSession } from '@/domain/auth/SessionProvider'
import { Anchor } from '@/shared/ui/Anchor'
import { PageHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Tabs'
import { Dialogs, ToastsSection } from './sheet/Overlays'
import { FieldsSection } from './sheet/Fields'
import { Buttons, Colour, Shape, TypeScale } from './sheet/Foundations'
import { Dropdowns, Filters, Lists, Tables } from './sheet/Lists'
import { OrderLists } from './sheet/OrderLists'
import { OrderParts } from './sheet/OrderParts'
import { People, Progress, States } from './sheet/Showcase'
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
  ['states', 'Empty & loading'],
  ['order', 'Order page'],
  ['orderlists', 'Orders list'],
] as const

export default function Gallery() {
  const { theme, toggleTheme } = useSession()
  return (
    <div className="gal">
      <PageHead
        eyebrow="Design system"
        title="Elements"
        actions={
          <div className="gal-theme">
            <span className="gal-small gal-semi">Theme</span>
            <Seg
              label="Theme"
              value={theme}
              onChange={(t) => t !== theme && toggleTheme()}
              options={[
                ['light', 'Light'],
                ['dark', 'Dark'],
              ]}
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
      <States />
      <OrderParts />
      <OrderLists />
    </div>
  )
}
