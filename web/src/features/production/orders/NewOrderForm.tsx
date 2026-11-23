import { useFormContext, useWatch } from 'react-hook-form'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Field, Fields } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Radio, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { US_STATES } from '@/data/catalog'
import { useProducts } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import type { Client } from '@/data/types'
import { divisorFor, minimumFor, slaRuleFor, tierHours, TIERS, type TierTerms } from '@/domain/assignment/sla'
import { money, TZ } from '@/shared/lib/format'
import type { Draft } from '@/domain/orders/orderFromDraft'

const STATES = Object.keys(US_STATES).sort()

function tierDetail(tier: string, base: number, terms: TierTerms | undefined): string {
  const by = divisorFor(tier, terms)
  const words =
    by === 1
      ? 'The client’s promised hours'
      : tier === 'rush'
        ? `${by === 4 ? 'A quarter' : `The promised hours ÷ ${by}`}, never under ${minimumFor(tier, terms)} hours`
        : by === 2
          ? 'Half the promised hours'
          : `The promised hours ÷ ${by}`
  return `${words} · ${tierHours(base, tier, terms)}h`
}

interface Props {
  clients: readonly Client[]
  pricing: boolean
  server: boolean
}

export function NewOrderForm({ clients, pricing, server }: Props) {
  const { counties } = useCoverage()
  const products = useProducts()
  const { setValue } = useFormContext<Draft>()
  const tier = useWatch<Draft, 'tier'>({ name: 'tier' })
  const county = useWatch<Draft, 'county'>({ name: 'county' })
  const state = useWatch<Draft, 'st'>({ name: 'st' })
  const client = useWatch<Draft, 'client'>({ name: 'client' })
  const product = useWatch<Draft, 'product'>({ name: 'product' })
  const terms = clients.find((c) => c.n === client)
  const promised = slaRuleFor(client, product).h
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
      <Card>
        <CardHead title="Property" />
        <CardBody>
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
            {server ? null : (
              <Field label="Parcel ID" optional name="parcel">
                <Input field mono id="n-pi" />
              </Field>
            )}
          </Fields>
        </CardBody>
      </Card>

      <Card top={16}>
        <CardHead title="Order" />
        <CardBody>
          <Fields>
            <Field label="Client" name="client">
              <Combobox
                field
                id="n-cl"
                options={clients.filter((c) => c.active !== false).map((c) => [c.n, c.n] as const)}
              />
            </Field>
            <Field label="Their file number" optional name="ref">
              <Input field mono id="n-rf" />
            </Field>
            <Field label="Product" name="product">
              <Select field id="n-pr" options={products.map((p) => [p.id, `${p.id} — ${p.n}`] as const)} />
            </Field>
            {server ? null : (
              <Field label="Effective date" optional name="eff" hint="Leave empty to search through today.">
                <DatePicker field id="n-ef" zone={TZ} />
              </Field>
            )}
            <Field label="Turnaround" as="group" id="n-ti" wide>
              <div className="tf-choices" role="radiogroup" aria-labelledby="n-ti">
                {TIERS.map((x) => (
                  <Radio
                    key={x.id}
                    field
                    name="n-tier"
                    card={{
                      title: `${x.n}${pricing && !server && x.up ? ` +${money(x.up).replace(/\.00$/, '')}` : ''}`,
                      detail: tierDetail(x.id, promised, terms),
                    }}
                    checked={tier === x.id}
                    onChange={() => setValue('tier', x.id, { shouldDirty: true })}
                  />
                ))}
              </div>
            </Field>
          </Fields>
        </CardBody>
      </Card>

      {server ? null : (
        <Card top={16}>
          <CardHead title="Parties and instructions" />
          <CardBody>
            <Fields>
              <Field label="Buyer or borrower" name="buyer">
                <Input field id="n-bu" />
              </Field>
              <Field label="Seller" optional name="seller">
                <Input field id="n-se" />
              </Field>
              <Field label="Instructions to the searcher" optional wide name="instr">
                <Textarea field id="n-in" placeholder="Carried through word for word" />
              </Field>
            </Fields>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
