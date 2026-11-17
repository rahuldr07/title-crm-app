import { useEffect, useState } from 'react'
import { z } from 'zod/mini'
import { PRODUCTS } from '@/data/catalog'
import { ASSIGN_STAGES } from '@/data/org'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useStageName } from '@/domain/company/naming'
import { deliveryOf, orderState } from '@/domain/orders/orderState'
import { useOrders } from '@/domain/orders/orders'
import { stageCounts } from '@/domain/orders/stageCounts'
import { findPerson, useStaff, whoName } from '@/domain/people/roster'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { TZ, money } from '@/shared/lib/format'
import { Owners } from '@/shared/ui/Avatar'
import { Due, Status } from '@/shared/ui/Chip'
import { Combobox } from '@/shared/ui/Combobox'
import { Select } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { KeyValues } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { FilterBar, StagePipeline } from '@/shared/ui/FilterBar'
import { Field, Fields, Form } from '@/shared/ui/Form'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { RowActions } from '@/shared/ui/RowActions'
import { QuickViews } from '@/shared/ui/QuickViews'
import { Seg, Tabs } from '@/shared/ui/Tabs'
import { Col, Row, Section } from './Frame'
import { COUNTY_OPTIONS } from './seed'

export function Tables() {
  const stageName = useStageName()
  const staff = useStaff()
  const rows: DataRow[] = useOrders()
    .filter((o) => !o.done)
    .sort((a, b) => a.due.getTime() - b.due.getTime())
    .slice(0, 5)
    .map((o) => ({
      id: o.id,
      k: orderState(o),
      label: `Order ${o.id}`,
      c: [
        { v: o.id, mono: true, s: o.cl },
        { v: o.pr },
        { v: o.prop, s: [o.co, o.st].filter(Boolean).join(', ') },
        { raw: <Status code={o.stt} />, sort: o.stt },
        { raw: <Due at={o.due} sent={deliveryOf(o)} zone={TZ} />, sort: o.due.getTime() },
        {
          raw: (
            <Owners
              stages={ASSIGN_STAGES.map((s) => {
                const id = o.a[s]
                const person = findPerson(staff, id)
                return { name: id ? whoName(id) : null, conflict: !!person?.conflict && (s === 'Typing' || s === 'Typing QC'), title: `${stageName(s)}: ${id ? whoName(id) : 'unassigned'}` }
              })}
            />
          ),
        },
        { v: money(o.fee), mono: true, sort: o.fee },
      ],
    }))
  const cols = [{ l: 'Order', w: 120, sort: true }, { l: 'Product', w: 95 }, { l: 'Property', w: 200, f: 1.4 }, { l: 'Stage', w: 120 }, { l: 'Due', w: 190, sort: true }, { l: `Stage owners, ${stageName('Search')} → ${stageName('RTS')}`, w: 190 }, { l: 'Fee', w: 90 }]
  return (
    <Section id="tables" n="09" title="Tables" intro="The workhorse. The header stays when you scroll, the first column stays when you swipe sideways, and the page itself never scrolls sideways.">
      <DataTable noun="orders" min={860} cols={cols} rows={rows} emptyText="No orders match." search="Search orders" />
    </Section>
  )
}

const uniq = (xs: string[]) => [...new Set(xs)].sort()

export function Filters() {
  const orders = useOrders()
  const statuses = useStatuses()
  const [stages, setStages] = useState<string[]>(['search'])
  const [clients, setClients] = useState<string[]>([])
  const [products, setProducts] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [view, setView] = useState<'mine' | 'team' | 'late'>('mine')
  const [quick, setQuick] = useState('all')
  const [tab, setTab] = useState('Details')
  const fit = (o: (typeof orders)[number]) => (!clients.length || clients.includes(o.cl)) && (!products.length || products.includes(o.pr)) && (!q || `${o.id} ${o.prop} ${o.cl}`.toLowerCase().includes(q.toLowerCase()))
  const counts = stageCounts(orders, fit)
  const shown = orders.filter((o) => !o.done && fit(o) && (!stages.length || stages.includes(o.stt))).length
  const open = orders.filter((o) => !o.done).length
  const countOf = (key: 'cl' | 'pr', v: string) => String(orders.filter((o) => !o.done && o[key] === v).length)
  const parts = [...(stages.length ? [`in ${stages.map((c) => statusName(c, statuses)).join(', ')}`] : []), ...(clients.length ? [`for ${clients.join(', ')}`] : []), ...(products.length ? [`${products.join(', ')} only`] : [])]
  const clear = () => {
    setStages([])
    setClients([])
    setProducts([])
    setQ('')
  }
  return (
    <Section id="filters" n="10" title="Filters" intro="One bar above every list. The pipeline picks stages in the order work flows, facets narrow the rest, and one sentence says what is on screen. Try it: the counts move with every filter.">
      <FilterBar
        label="Filters"
        pipeline={<StagePipeline counts={counts} chosen={stages} onToggle={(c) => setStages(stages.includes(c) ? stages.filter((x) => x !== c) : [...stages, c])} onClear={() => setStages([])} />}
        search={{ label: 'Order, address, county or client', value: q, onChange: setQ }}
        facets={
          <>
            <Combobox facet multi label="Client" options={uniq(orders.map((o) => o.cl)).map((v) => ({ v, label: v, meta: countOf('cl', v) }))} value={clients} onChange={setClients} />
            <Combobox facet multi label="Product" options={uniq(orders.map((o) => o.pr)).map((v) => ({ v, label: v, meta: countOf('pr', v) }))} value={products} onChange={setProducts} />
          </>
        }
        summary={`Showing ${shown} of ${open} open orders${parts.length ? ` ${parts.join(', ')}` : ''}`}
        onClear={parts.length ? clear : undefined}
      />
      <span className="gal-label">Views and record tabs</span>
      <Seg
        label="Saved views"
        value={view}
        onChange={setView}
        options={[
          ['mine', 'My queue', 12],
          ['team', 'Team', 17],
          ['late', 'Past due', 2, 'danger'],
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <QuickViews views={[{ key: 'all', label: 'All', count: 76 }, { key: 'mine', label: 'Mine', count: 12 }, { key: 'late', label: 'Past due', count: 3, urgent: true }]} active={quick} onPick={setQuick} />
      </div>
      <Tabs tabs={['Details', 'Assignment', 'Quality', ['Documents', 3]]} value={tab} onChange={setTab} />
    </Section>
  )
}

const SHIFTS = [
  ['day', 'Day, 6 AM to 3 PM IST'],
  ['late', 'Late, 2 PM to 11 PM IST'],
] as const

export function Dropdowns() {
  const staff = useStaff()
  const [county, setCounty] = useState('Cambria, PA')
  const [person, setPerson] = useState('')
  const [products, setProducts] = useState<string[]>(['COS', 'TOS'])
  const [rows, setRows] = useState('25')
  const form = useZodForm(z.object({ shift: z.string().check(z.minLength(1, 'Pick a shift. It sets when this person’s day starts in IST.')) }), { shift: '' })
  useEffect(() => {
    void form.trigger()
  }, [form])
  const noop = () => undefined
  return (
    <Section id="dropdowns" n="11" title="Dropdowns, menus, popovers" intro="One listbox for every choice that needs more than a word: search, groups, a check on the chosen value, and a line of why when an option needs one. All of these work with the keyboard.">
      <Fields>
        <Field label="County" hint="Grouped by state, with search. It decides the recording conventions.">
          <Combobox field search value={county} onChange={setCounty} options={COUNTY_OPTIONS} />
        </Field>
        <Field label="Give Search to" hint="Load against today's target. Anyone at target can still be picked, but it asks why.">
          <PersonPicker label="Give Search to" people={staff} value={person} onChange={setPerson} stage="Search" clear="Nobody yet" />
        </Field>
        <Field label="Products this client orders">
          <Combobox field multi value={products} onChange={setProducts} options={PRODUCTS.map((p) => ({ v: p.id, label: p.id, desc: p.n }))} />
        </Field>
        <Form form={form} onSubmit={noop} guard={false}>
          <Field label="Shift" name="shift">
            <Combobox field options={SHIFTS} />
          </Field>
        </Form>
        <Field label="Role">
          <Combobox field disabled why="Changing a role needs the people capability." value="staff" options={[['staff', 'Staff']]} />
        </Field>
        <Field label="Rows per page" hint="Short, plain lists only.">
          <Select field value={rows} onChange={setRows} options={[['25', '25'], ['50', '50'], ['100', '100']]} />
        </Field>
      </Fields>
      <Row>
        <Col label="Row actions">
          <RowActions name="Shelby, TN" actions={[{ label: 'Edit', onSelect: noop }, { label: 'Move up', refused: 'Shelby, TN is already first.', onSelect: noop }, { label: 'Remove', danger: true, onSelect: noop }]} />
        </Col>
        <Col label="Tooltip">
          <span className="tf-tooltip" role="tooltip">
            MGR × LIEN is 24h · received 08/02 5:30 PM ET
          </span>
        </Col>
        <Col label="Popover">
          <div className="tf-popover">
            <b className="gal-small" style={{ display: "block", marginBottom: "var(--space-2)" }}>How your day is sized</b>
            <KeyValues
              rows={[
                ['Target', <span className="gal-mono">19</span>],
                ['Done', <span className="gal-mono">15</span>],
                ['Room left', <span className="gal-mono">4</span>],
              ]}
            />
          </div>
        </Col>
      </Row>
    </Section>
  )
}

export function Lists() {
  return (
    <Section id="lists" n="11b" title="Lists" intro="A short stack of rows: an icon, a title with one line under it, and something on the right. A row that goes somewhere is a button, with hover and focus.">
      <Col label="Rows that open something">
        <List>
          <ListItem icon="⚑" title="2 orders past due" detail="The client is already owed an explanation" right="→" onClick={() => undefined} />
          <ListItem icon="◷" title="3 leads need following up" detail="Flagged, or gone quiet on their own" right="→" onClick={() => undefined} />
        </List>
      </Col>
      <Col label="Rows that only inform">
        <List>
          <ListItem title="Audit log" detail="Default 395 days, at least 90. Cleared automatically." />
          <ListItem title="Exports" detail="Default 30 days, at least 7. Not cleared automatically yet." />
        </List>
      </Col>
    </Section>
  )
}
