import { useFormContext, useWatch } from 'react-hook-form'
import { Card, Label } from '@/shared/ui/Card'
import { Field, Fields } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Tabs'
import { US_STATES } from '@/data/catalog'
import { useProducts } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import type { Client } from '@/data/types'
import { TIERS } from '@/domain/assignment/sla'
import { money, TZ } from '@/shared/lib/format'
import type { Draft } from './fromMail'

const STATES = Object.keys(US_STATES).sort()

interface Props {
  clients: readonly Client[]
  pricing: boolean
  server: boolean
}

export function NewOrderForm({ clients, pricing, server }: Props) {
  const { counties } = useCoverage()
  const products = useProducts()
  const { register, setValue } = useFormContext<Draft>()
  const tier = useWatch<Draft, 'tier'>({ name: 'tier' })
  const county = useWatch<Draft, 'county'>({ name: 'county' })
  const state = useWatch<Draft, 'st'>({ name: 'st' })
  const places = [...counties]
    .sort((x, y) => x.st.localeCompare(y.st) || x.n.localeCompare(y.n))
    .map((c) => ({ v: `${c.n}, ${c.st}`, label: `${c.n}, ${c.st}`, group: `${c.st} · ${US_STATES[c.st] ?? c.st}` }))
  const key = county ? `${county}, ${state}` : ''
  if (key && !places.some((p) => p.v === key)) places.push({ v: key, label: `${key} (not on file)`, group: `${state} · ${US_STATES[state] ?? state}` })
  const pickCounty = (v: string) => {
    const c = counties.find((x) => `${x.n}, ${x.st}` === v)
    if (!c) return
    setValue('county', c.n, { shouldDirty: true, shouldValidate: true })
    setValue('st', c.st, { shouldDirty: true })
  }
  return (
    <div>
      <Card padded>
        <Label>Property</Label>
        <Fields>
          <Field label="Address" wide name="addr">
            <Input field id="n-ad" placeholder="Street, city" />
          </Field>
          <Field label="County" id="n-co" name="county">
            <Combobox
              field
              search
              placeholder="Search by county or state"
              options={places}
              value={key}
              onChange={pickCounty}
            />
          </Field>
          <Field label="State" name="st">
            <Select field id="n-st" options={[['', 'Set by the county'], ...STATES.map((s) => [s, s] as const)]} />
          </Field>
          <Field label="Parcel ID (optional)" name="parcel">
            <Input field mono id="n-pi" disabled={server} />
          </Field>
        </Fields>
      </Card>

      <Card padded top={16}>
        <Label>Order</Label>
        <Fields>
          <Field label="Client" name="client">
            <Combobox
              field
              id="n-cl"
              options={clients.filter((c) => c.active !== false).map((c) => [c.n, c.n] as const)}
            />
          </Field>
          <Field label="Their file number (optional)" name="ref">
            <Input field mono id="n-rf" />
          </Field>
          <Field label="Product" name="product">
            <Select field id="n-pr" options={products.map((p) => [p.id, `${p.id} — ${p.n}`] as const)} />
          </Field>
          <Field label="Effective date" name="eff">
            <DatePicker field id="n-ef" zone={TZ} />
          </Field>
          <Field
            label="Turnaround"
            as="group"
            wide
            hint="Priority halves the SLA, rush quarters it. The due date on the right follows."
          >
            <Seg
              field
              value={tier}
              onChange={(v) => setValue('tier', v, { shouldDirty: true })}
              options={TIERS.map((x) => [x.id, `${x.n}${pricing && !server && x.up ? ` +${money(x.up)}` : ''}`] as const)}
            />
          </Field>
        </Fields>
      </Card>

      <Card padded top={16}>
        <Label>Parties</Label>
        <Fields>
          <Field label="Buyer / borrower" name="buyer">
            <Input field id="n-bu" />
          </Field>
          <Field label="Seller" name="seller">
            <Input field id="n-se" />
          </Field>
        </Fields>
        <Note top={10}>Each name is indexed separately for the judgment and lien search. Put one name per box.</Note>
      </Card>

      <Card padded top={16}>
        <Label>Instructions to the searcher</Label>
        <Textarea
          label="Instructions to the searcher"
          id="n-in"
          placeholder="Anything the abstractor needs to know — carried through verbatim"
          {...register('instr')}
        />
      </Card>
    </div>
  )
}
