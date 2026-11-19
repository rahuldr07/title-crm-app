import { Card } from '@/shared/ui/Card'
import type { PettyConfig } from '@/data/types'
import { setConfig } from './pettyStore'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useDraft } from '@/shared/hooks/useDraft'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useUi } from '@/shared/ui/UiProvider'
import { Field, Fields } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { SettingsSection } from '@/shared/ui/SettingsLayout'

const digits = (v: string) => Number(v.replace(/\D/g, ''))
const grouped = (n: number) => (n ? n.toLocaleString('en-IN') : '')

export function PettySettings({ cfg }: { cfg: PettyConfig }) {
  const { me } = useSession()
  const { toast } = useUi()
  const staff = useStaff()
  const d = useDraft<PettyConfig>(cfg, (k, v) =>
    (k === 'float' || k === 'limit') && !(Number(v) > 0) ? 'Enter an amount above ₹0.' : setConfig(me, k, v),
    { float: 'Float', limit: 'Cash ceiling', custodian: 'Who holds the box', countEvery: 'Counted every' },
  )
  const people = staff.filter((p) => p.active !== false).map((p) => p.n)
  const holders = people.includes(d.value.custodian) ? people : [d.value.custodian, ...people]

  return (
    <>
      <SettingsSection title="The box" sub="How much it holds, and the most one payment may be.">
        <Card padded>
          <Fields>
            <Field label="Float" hint="A top-up brings the box back to this.">
              <Input field mono className="w-36" inputMode="numeric" prefix="₹" value={grouped(d.value.float)} {...(d.bad === 'float' ? { 'aria-invalid': true } : {})} onChange={(e) => d.set('float', digits(e.target.value))} />
            </Field>
            <Field label="Cash ceiling" hint="Above this, pay by bank transfer.">
              <Input field mono className="w-36" inputMode="numeric" prefix="₹" value={grouped(d.value.limit)} {...(d.bad === 'limit' ? { 'aria-invalid': true } : {})} onChange={(e) => d.set('limit', digits(e.target.value))} />
            </Field>
          </Fields>
        </Card>
      </SettingsSection>
      <SettingsSection title="Its keeper and the count">
        <Card padded>
          <Fields>
            <Field label="Who holds the box">
              <Select field value={d.value.custodian} onChange={(v) => d.set('custodian', v)} options={holders.map((n) => [n, n] as const)} />
            </Field>
            <Field label="Counted every" hint="Someone other than the keeper counts it.">
              <Select
                field
                value={d.value.countEvery}
                onChange={(v) => d.set('countEvery', v)}
                options={[
                  ['week', 'Week'],
                  ['month', 'Month'],
                ]}
              />
            </Field>
          </Fields>
        </Card>
      </SettingsSection>
      <DraftBar drafts={[d]} onSaved={() => toast({ title: 'Petty cash settings saved' })} />
    </>
  )
}
