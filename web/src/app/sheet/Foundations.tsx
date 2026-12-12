import { Icon } from '@/shared/ui/Icon'
import { Glyph } from '@/shared/ui/IntentIcon'
import { HUES } from '@/shared/lib/hue'
import { useVariant } from '@/shared/lib/appearance'
import { MailButton } from '@/shared/ui/Anchor'
import { Btn, IconButton, LinkButton, Press } from '@/shared/ui/Button'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Col, Row, Section } from './Frame'

const CARRIERS = [
  ['Surfaces', ['--background', '--card', '--surface2', '--surface3', '--border', '--control']],
  ['Ink', ['--foreground', '--ink2', '--placeholder']],
  ['Accent', ['--primary', '--primary-foreground', '--accent-soft', '--accent-text', '--ring']],
] as const

const STATES = ['danger', 'warning', 'success', 'info'] as const

const STEPS = [
  ['--text-fig', '44 · figure', '90.1%'],
  ['--text-title', '32 · title', 'Sign in to Title CRM'],
  ['--text-page', '24 · page title', 'Orders'],
  ['--text-xl', '20 · dialog title', 'Cancel order 4192254-2?'],
  ['--text-lg', '18 · section', 'Past due, needs attention first'],
  ['--text-base', '16 · body', 'The stages still to run need 10.8 h of work and the deadline passed 6 h ago.'],
  ['--text-15', '15 · control', 'Cambria, PA'],
  ['--text-sm', '14 · table', '118 Sara Ln, Johnstown'],
  ['--text-13', '13 · meta', 'Received 08/02 5:30 PM ET · MGR × LIEN'],
  ['--text-xs', '12 · label', 'Due (ET)'],
] as const

const WEIGHTS = [
  ['--weight-regular', '400 regular'],
  ['--weight-medium', '500 medium'],
  ['--weight-semibold', '600 semibold'],
] as const

const SHAPES = [
  ['--radius-xs', 'xs · 6'],
  ['--radius-ctl', 'ctl · 12'],
  ['--radius-card', 'card · 18'],
  ['--radius-sheet', 'sheet · 24'],
  ['--radius-dialog', 'dialog · 28'],
  ['--radius-full', 'full'],
] as const

const DEPTH = [
  ['--shadow-float', 'Float', 'Menu, popover, toast'],
  ['--shadow-modal', 'Modal', 'Dialog, sheet'],
] as const

const VARIANTS = ['primary', 'secondary', 'outline', 'ghost', 'destructive', 'danger', 'hero', 'inverse'] as const
const SIZES = ['sm', 'md', 'lg'] as const

const Swatches = ({ items }: { items: readonly string[] }) => (
  <div className="gal-sw-grid">
    {items.map((token) => (
      <div className="gal-sw" key={token}>
        <i style={{ background: `var(${token})` }} />
        <code>{token}</code>
      </div>
    ))}
  </div>
)

const Trios = ({ names, prefix }: { names: readonly string[]; prefix: string }) => (
  <div className="gal-sw-grid">
    {names.map((name) => (
      <div className="gal-trio" key={name} style={{ background: `var(--${prefix}${name}-soft)`, color: `var(--${prefix}${name}-text)` }}>
        <i style={{ background: `var(--${prefix}${name}-solid)` }} />
        <code>
          --{prefix}
          {name}-*
        </code>
      </div>
    ))}
  </div>
)

export function Colour() {
  return (
    <Section id="colour" n="01" title="Colour" intro="Every carrier by name. The accent is for the one primary action, selection, progress and links; the four states and the six hues only ever appear as a solid, soft and text trio, with a word.">
      {CARRIERS.map(([label, items]) => (
        <Col key={label} label={label}>
          <Swatches items={items} />
        </Col>
      ))}
      <Col label="States: solid, soft, text">
        <Trios names={STATES} prefix="" />
      </Col>
      <Col label="Hues: solid, soft, text">
        <Trios names={HUES} prefix="hue-" />
      </Col>
    </Section>
  )
}

export function TypeScale() {
  const font = useVariant() === 'reference' ? 'The device’s own font (Segoe UI on Windows)' : 'Google Sans Flex'
  return (
    <Section id="type" n="02" title="Type" intro={`${font} for everything you read, Roboto Mono for anything you compare: money, counts, order numbers, dates and times. Ten steps, three weights.`}>
      <div>
        {STEPS.map(([token, spec, text]) => (
          <div className="gal-type" key={token}>
            <code>
              {spec}
              <br />
              {token}
            </code>
            <span style={{ fontSize: `var(${token})`, lineHeight: 1.2 }}>{text}</span>
          </div>
        ))}
        {WEIGHTS.map(([token, spec]) => (
          <div className="gal-type" key={token}>
            <code>{spec}</code>
            <span style={{ fontWeight: `var(${token})` }}>Finish the search and pass it on</span>
          </div>
        ))}
        <div className="gal-type">
          <code>mono</code>
          <span className="gal-mono">4192254-2 · $1,285.09 · ₹24,052 · 08/03 6:00 PM ET</span>
        </div>
      </div>
    </Section>
  )
}

export function Shape() {
  return (
    <Section id="shape" n="03" title="Shape and depth" intro="Radius grows with the size of the object. A line at rest; a shadow only on what floats or is modal." bare>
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
            <br />
            <code>{token}</code>
          </div>
        ))}
      </div>
    </Section>
  )
}

const Plus = () => (
  <Icon name="plus" />
)

export function Buttons() {
  const why = 'Needs the server, which is not connected yet.'
  const reference = useVariant() === 'reference'
  return (
    <Section id="buttons" n="05" title="Buttons" intro="One primary action per area; the rest step down in weight. Destructive is the quiet red outline, danger the filled red a confirmed loss uses. Hero and inverse are old names that draw as primary and ghost.">
      {SIZES.map((size) => (
        <Row key={size}>
          {VARIANTS.map((variant) => (
            <Btn key={variant} variant={variant} size={size}>
              {variant} {size}
            </Btn>
          ))}
        </Row>
      ))}
      <div className="gal-g3">
        <Col label="With an icon, and busy">
          <Row>
            <Btn>
              <Plus />
              New order
            </Btn>
            <Btn busy>Approving payroll</Btn>
          </Row>
        </Col>
        <Col label="Disabled, with the reason">
          <div>
            <Btn disabled why={why}>
              Create the workspace
            </Btn>
          </div>
        </Col>
        <Col label="Icon button with its tooltip, and copy">
          <Row>
            <IconButton size="icon" label="Add a note">
              <Plus />
            </IconButton>
            <IconButton size="icon" label="Add a charge" disabled why="The order is already invoiced.">
              <Plus />
            </IconButton>
            {reference ? (
              <span className="inline-flex h-4 w-4">
                <Glyph>
                  <path d="M4 6l4 4 4-4" />
                </Glyph>
              </span>
            ) : null}
            <span className="gal-mono">4192254-2</span>
            <CopyButton value="4192254-2" what="order number" />
          </Row>
        </Col>
        <Col label="Link button, Press and a mail link">
          <Row>
            <LinkButton>Show 27 more</LinkButton>
            <Press className="tf-btn tf-btn--outline" label="Try again">
              Try again
            </Press>
            <MailButton href="mailto:ap@example.com" onClick={(e) => e.preventDefault()}>
              Open in mail
            </MailButton>
          </Row>
        </Col>
      </div>
    </Section>
  )
}
