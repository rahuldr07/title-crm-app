import { useOrders } from '@/domain/orders/orders'
import { fmtDT, money, TZ } from '@/shared/lib/format'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Col, Row, Section } from './Frame'

const BRAND = [
  ['Primary', '--primary'],
  ['Secondary', '--secondary'],
  ['Brand fill', '--tone-brand-fill'],
  ['Sidebar', '--sidebar'],
  ['Hero', '--hero-gradient'],
  ['Page', '--background'],
  ['Card', '--card'],
  ['Muted', '--muted'],
  ['Field edge', '--input'],
  ['Focus', '--ring'],
] as const

const MEANING = [
  ['Success', '--success'],
  ['Warning', '--warning'],
  ['Danger', '--destructive'],
  ['Info', '--info'],
] as const

const SHAPES = [
  ['--radius-xs', '4 check'],
  ['--radius-md', '9.6 tab'],
  ['--radius-lg', '12 control'],
  ['--radius-xl', '16.8 card'],
  ['--radius-2xl', '21.6 dialog'],
  ['--radius-full', 'full chip'],
] as const

const DEPTH = [
  ['--hairline', 'Hairline', 'Cards at rest'],
  ['--shadow-xs', 'xs', 'Controls, tables'],
  ['--shadow-md', 'md', 'Hovered tile'],
  ['--shadow-lg', 'lg', 'Menu, popover'],
  ['--shadow-xl', 'xl', 'Dialog, toast'],
] as const

const Swatches = ({ items }: { items: readonly (readonly [string, string])[] }) => (
  <div className="gal-sw-grid">
    {items.map(([name, token]) => (
      <div className="gal-sw" key={token}>
        <i style={{ background: `var(${token})` }} />
        <b>{name}</b>
        <code>{token}</code>
      </div>
    ))}
  </div>
)

export function Colour() {
  return (
    <Section id="colour" n="01" title="Colour" intro="Brand for action and selection, four tones for meaning, and status colours that belong to the company. Switch the theme above to check dark.">
      <span className="gal-label">Brand and surfaces</span>
      <Swatches items={BRAND} />
      <span className="gal-label">Meaning</span>
      <Swatches items={MEANING} />
    </Section>
  )
}

export function TypeScale() {
  const order = useOrders()[0]
  const sample = order ? `${order.id} · ${money(order.fee)} · ₹24,052 · ${fmtDT(order.due)}` : ''
  const row = (spec: string, node: React.ReactNode) => (
    <div className="gal-type">
      <code>{spec}</code>
      {node}
    </div>
  )
  return (
    <Section id="type" n="02" title="Type" intro="Manrope for everything you read, IBM Plex Mono for anything you compare: money, counts, order numbers, dates and times.">
      <div>
        {row('33 · display', <span style={{ font: 'var(--weight-extrabold) var(--text-display)/1.1 var(--font-heading)', letterSpacing: 'var(--tracking-display)' }}>Sign-in headline</span>)}
        {row('30 · metric', <span className="gal-mono" style={{ font: 'var(--weight-extrabold) var(--text-3xl)/1.1 var(--font-heading)' }}>90.1%</span>)}
        {row('24 · page title', <span style={{ font: 'var(--weight-extrabold) var(--text-page)/1.2 var(--font-heading)' }}>Orders</span>)}
        {row('18 · section', <span style={{ font: 'var(--weight-bold) var(--text-lg)/1.3 var(--font-heading)' }}>Past due, needs attention first</span>)}
        {row('16 · card title', <span style={{ font: 'var(--weight-semibold) var(--text-base)/1.3 var(--font-heading)' }}>Stage checkpoints</span>)}
        {row('14 · body', <span>The stages still to run need 10.8h of work and the deadline passed 6h ago.</span>)}
        {row('13 · secondary', <span className="gal-small">Received {order ? fmtDT(order.recv) : ''} {TZ} · {order?.cl} × {order?.pr}</span>)}
        {row('12 · label, chip', <span className="gal-label">Due (ET)</span>)}
        {row('14 · mono', <span className="gal-mono">{sample}</span>)}
      </div>
    </Section>
  )
}

export function Shape() {
  return (
    <Section id="shape" n="03" title="Shape and depth" intro="Radius grows with the size of the object; shadow says whether something sits on the page or floats above it." bare>
      <Row>
        {SHAPES.map(([r, name]) => (
          <div className="gal-col" key={r} style={{ justifyItems: 'center' }}>
            <span className="gal-chip" style={{ borderRadius: `var(${r})` }} />
            <span className="gal-small gal-mono">{name}</span>
          </div>
        ))}
      </Row>
      <div className="gal-g4">
        {DEPTH.map(([token, name, use]) => (
          <div className="gal-depth" key={token} style={{ boxShadow: `var(${token})` }}>
            <b>{name}</b>
            <br />
            {use}
          </div>
        ))}
      </div>
    </Section>
  )
}

export function Buttons() {
  const why = 'Needs the server, which is not connected yet.'
  return (
    <Section id="buttons" n="04" title="Buttons" intro="One primary action per area. The rest step down in weight.">
      <Row>
        <Btn>Finish Search</Btn>
        <Btn variant="secondary">Assign all</Btn>
        <Btn variant="outline">Open report</Btn>
        <Btn variant="ghost">Cancel</Btn>
        <Btn variant="destructive">Mark lost</Btn>
        <LinkButton>Show 27 more</LinkButton>
      </Row>
      <Row>
        <Btn size="lg">Create order</Btn>
        <Btn>Default</Btn>
        <Btn size="sm" variant="outline">
          Small
        </Btn>
      </Row>
      <div className="gal-g2">
        <Col label="Busy">
          <div>
            <Btn busy>Approving payroll</Btn>
          </div>
        </Col>
        <Col label="Disabled, with the reason">
          <div>
            <Btn disabled why={why}>
              Create the workspace
            </Btn>
          </div>
        </Col>
      </div>
    </Section>
  )
}
