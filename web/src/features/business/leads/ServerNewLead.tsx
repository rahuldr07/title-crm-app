import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { Field, Fields } from '@/shared/ui/Form'
import { PageHead } from '@/shared/ui/PageHead'
import { useStaff } from '@/domain/people/roster'
import { useUi } from '@/shared/ui/UiProvider'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { useLeadWrites, useLeadWritesPending } from '@/domain/leads/useLeadsServer'
import { OPEN_STATUSES, STATUS_LABEL, newLeadBody, newLeadProblem, ownerOptions, type NewLeadInput } from '@/domain/leads/leads.map'
import { blockedBy } from '@/shared/lib/buttonProps'

const BLANK: NewLeadInput = { company: '', location: '', status: 'new', owner: '', value: '', followUp: '', note: '', contactName: '', contactEmail: '', contactPhone: '', contactRole: '' }

export function ServerNewLead() {
  const navigate = useGo()
  const book = useLeadBook()
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const staff = useStaff()
  const { toast } = useUi()
  const [v, setV] = useState<NewLeadInput>(BLANK)
  const [fault, setFault] = useState<string | null>(null)
  const refused = leadRefusal(book, 'Adding a lead')
  const set = <K extends keyof NewLeadInput>(k: K, value: NewLeadInput[K]) => setV((p) => ({ ...p, [k]: value }))
  const dupe = book.leads.find((l) => l.company_name.trim().toLowerCase() === v.company.trim().toLowerCase())

  const submit = async () => {
    if (refused) return setFault(refused)
    const problem = newLeadProblem(v)
    if (problem) return setFault(problem)
    if (v.value.trim() && !book.caps.priced) return setFault('Setting a deal value needs permission to see pricing and invoices.')
    const out = await writes.create(newLeadBody(v))
    if (out.error || !out.value) return setFault(out.error ?? 'The lead could not be added.')
    toast({ title: `${out.value.company_name} added`, rec: out.value.company_name })
    navigate({ to: '/clients/prospects/$leadId', params: { leadId: out.value.id } })
  }

  return (
    <>
      <PageHead band parent={{ to: '/clients', search: { part: 'prospects' }, label: 'Leads' }} title="Add a lead" />
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
        {fault ? (
          <div role="alert">
            <Banner tone="danger" margin="0 0 12px">
              {fault}
            </Banner>
          </div>
        ) : null}
        {dupe ? (
          <Banner tone="warning" margin="0 0 12px">
            There is already a lead called {dupe.company_name} ({STATUS_LABEL[dupe.status][0]}). Open that one instead of adding it twice.
          </Banner>
        ) : null}
        <Card padded>
          <Fields>
            <Field label="Company" wide>
              <Input label="Company" value={v.company} onChange={(e) => set('company', e.target.value)} />
            </Field>
            <Field label="Location">
              <Input label="Location" placeholder="Houston, TX" value={v.location} onChange={(e) => set('location', e.target.value)} />
            </Field>
            <Field label="Status">
              <Select label="Status" value={v.status} onChange={(s) => set('status', s)} options={OPEN_STATUSES.map((s) => [s, STATUS_LABEL[s][0]] as const)} />
            </Field>
            <Field label="Owner">
              <Select label="Owner" value={v.owner} onChange={(o) => set('owner', o)} options={ownerOptions(staff)} />
            </Field>
            <Field label="Follow up on" hint="YYYY-MM-DD." optional>
              <Input label="Follow up on" mono placeholder="2026-08-20" value={v.followUp} onChange={(e) => set('followUp', e.target.value)} />
            </Field>
            {book.caps.priced ? (
              <Field label="Deal value (USD)" hint="A year of work." optional>
                <Input label="Deal value" mono value={v.value} onChange={(e) => set('value', e.target.value)} />
              </Field>
            ) : null}
          </Fields>
        </Card>
        <Card padded top={16}>
          <Fields>
            <Field label="Contact name">
              <Input label="Contact name" value={v.contactName} onChange={(e) => set('contactName', e.target.value)} />
            </Field>
            <Field label="Role">
              <Input label="Contact role" placeholder="places the orders" value={v.contactRole} onChange={(e) => set('contactRole', e.target.value)} />
            </Field>
            <Field label="Email">
              <Input label="Contact email" type="email" value={v.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} />
            </Field>
            <Field label="Phone">
              <Input label="Contact phone" type="tel" value={v.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
            </Field>
          </Fields>
        </Card>
        <Card padded top={16}>
          <Field label="What you know so far" wide>
            <Textarea field label="What you know so far" placeholder="How you came across them, what was said, what you promised" value={v.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
        </Card>
        <div className="mt-4 flex gap-2">
          <Btn submit {...blockedBy(refused)} busy={busy}>
            Add lead
          </Btn>
          <Btn variant="outline" onClick={() => navigate({ to: '/clients', search: { part: 'prospects' } })}>
            Cancel
          </Btn>
        </div>
      </form>
    </>
  )
}
