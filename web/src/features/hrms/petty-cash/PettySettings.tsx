import { Card, Label } from '@/shared/ui/Card'
import type { PettyConfig } from '@/data/types'
import { setConfig } from './pettyStore'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useDraft } from '@/shared/hooks/useDraft'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useUi } from '@/shared/ui/UiProvider'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'

export function PettySettings({ cfg }: { cfg: PettyConfig }) {
  const { me } = useSession()
  const { toast } = useUi()
  const staff = useStaff()
  const d = useDraft<PettyConfig>(cfg, (k, v) =>
    (k === 'float' || k === 'limit') && !(Number(v) > 0) ? 'Float and cash ceiling need an amount above ₹0.' : setConfig(me, k, v),
  )
  const people = staff.filter((p) => p.active !== false).map((p) => p.n)
  const holders = people.includes(d.value.custodian) ? people : [d.value.custodian, ...people]

  return (
    <Card padded>
      <Label>How this box is run</Label>
      <Fields>
        <Field label="Float (₹)" hint="Topped back up to this when it runs low.">
          <Input field mono id="pc-float" type="number" min={1} value={String(d.value.float)} onChange={(e) => d.set('float', Number(e.target.value))} />
        </Field>
        <Field label="Cash ceiling (₹)" hint="Anything above goes by bank transfer against an invoice.">
          <Input field mono id="pc-limit" type="number" min={1} value={String(d.value.limit)} onChange={(e) => d.set('limit', Number(e.target.value))} />
        </Field>
      </Fields>
      <Field label="Who holds the box" style={{ marginTop: 12 }}>
        <Select field id="pc-cust" value={d.value.custodian} onChange={(v) => d.set('custodian', v)} options={holders.map((n) => [n, n] as const)} />
      </Field>
      <Field label="Counted every">
        <Select
          field
          id="pc-ce"
          value={d.value.countEvery}
          onChange={(v) => d.set('countEvery', v)}
          options={[
            ['week', 'Week'],
            ['month', 'Month'],
          ]}
        />
      </Field>
      <DraftBar drafts={[d]} onSaved={() => toast({ title: 'Petty cash settings saved' })} />
    </Card>
  )
}
