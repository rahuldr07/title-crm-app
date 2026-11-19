import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Input } from '@/shared/ui/Controls'
import { KeyValues } from '@/shared/ui/DetailList'
import { DraftBar } from '@/shared/ui/DraftBar'
import { Field, Fields } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'
import { useServerDraft } from '@/shared/hooks/useDraft'
import { inr2 } from '@/domain/company/money'
import { pettyRefusal, usePettyBook } from '@/domain/pettyCash/pettyBook'
import { usePettyWrites } from '@/domain/pettyCash/usePettyServer'
import { amountProblem, num } from '@/domain/pettyCash/petty.map'
import type { WireBox } from '@/domain/pettyCash/petty.api'

interface BoxDraft {
  float: string
  limit: string
  every: string
}

const problemOf = (v: BoxDraft): string | null =>
  amountProblem(v.float) ?? amountProblem(v.limit) ?? (/^\d+$/.test(v.every.trim()) && Number(v.every) >= 1 ? null : 'Counted every is a whole number of days, 1 or more.')

function BoxEdit({ box }: { box: WireBox }) {
  const writes = usePettyWrites()
  const { toast } = useUi()
  const saved: BoxDraft = { float: String(num(box.float_amount)), limit: String(num(box.entry_limit)), every: String(box.count_every_days) }
  const send = async (v: BoxDraft) =>
    problemOf(v) ?? (await writes.changeBox(box.id, { float_amount: Number(v.float).toFixed(2), entry_limit: Number(v.limit).toFixed(2), count_every_days: Number(v.every) })).error
  const d = useServerDraft(saved, send, () => toast({ title: 'Petty cash settings saved', rec: box.name }))
  const field = (k: keyof BoxDraft, label: string, hint: string, unit?: string) => (
    <Field label={label} hint={hint}>
      <Inline gap={8}>
        <Input field mono inputMode="decimal" className={unit ? 'w-24' : 'w-36'} {...(unit ? {} : { prefix: '₹' })} value={d.value[k]} onChange={(e) => d.set(k, e.target.value)} />
        {unit ? <span className="text-13">{unit}</span> : null}
      </Inline>
    </Field>
  )
  return (
    <>
      <SettingsSection title="The box" sub={`${box.name}, kept by ${box.custodian_name}.`}>
        <Card padded>
          <Fields>
            {field('float', 'Float', 'A top-up brings the box back to this.')}
            {field('limit', 'Cash ceiling', 'Above this, pay by bank transfer.')}
            {field('every', 'Counted every', 'Someone other than the keeper counts it.', 'days')}
          </Fields>
        </Card>
      </SettingsSection>
      <DraftBar drafts={[d]} busy={d.saving} />
    </>
  )
}

export function ServerPettySettings() {
  const book = usePettyBook()
  const box = book.boxes.find((b) => !b.retired) ?? book.boxes[0]
  if (!box) {
    return book.unread.includes('boxes') ? (
      <Banner tone="danger" title="Petty cash could not be read from the server" margin={0}>
        Reload to try again.
      </Banner>
    ) : (
      <Note margin={0}>No cash box is set up yet.</Note>
    )
  }
  const refused = pettyRefusal(book, 'Changing the cash box', 'manage', 'boxes')
  if (!refused) return <BoxEdit key={`${box.id}-${box.float_amount}-${box.entry_limit}-${box.count_every_days}`} box={box} />
  return (
    <SettingsSection title="The box" sub={refused}>
      <KeyValues
        rows={[
          ['Box', box.name],
          ['Kept by', box.custodian_name],
          ['Float', inr2(num(box.float_amount))],
          ['Cash ceiling', inr2(num(box.entry_limit))],
          ['Counted every', `${box.count_every_days} days`],
        ]}
      />
    </SettingsSection>
  )
}
