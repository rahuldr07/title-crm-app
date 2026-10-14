import { useEffect } from 'react'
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
  const { register, setValue, subscribe } = useFormContext<Draft>()
  const tier = useWatch<Draft, 'tier'>({ name: 'tier' })
  useEffect(
    () =>
      subscribe({
        name: 'county',
        formState: { values: true },
        callback: ({ values }) => {
          const st = counties.find((c) => c.n === values.county)?.st
          if (st && st !== values.st) setValue('st', st, { shouldDirty: true })
        },
      }),
    [subscribe, setValue, counties],
  )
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
              placeholder="e.g. Cambria"
              options={counties.map((c) => [c.n, `${c.n}, ${c.st}`] as const)}
            />
          </Field>
          <Field label="State" name="st">
            <Select field id="n-st" options={STATES.map((s) => [s, s] as const)} />
          </Field>
          <Field label="Parcel ID" name="parcel">
            <Input field mono id="n-pi" placeholder="optional" disabled={server} />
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
          <Field label="Their file number" name="ref">
            <Input field mono id="n-rf" placeholder="optional" />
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
