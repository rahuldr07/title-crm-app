import { useWatch } from 'react-hook-form'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Combobox } from '@/shared/ui/Combobox'
import { Checkbox, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { LSTATUS } from '@/data/budget'
import { whoName, useStaff } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { labelOf } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { leadAge, sameCompany, useLeads } from '@/domain/leads/leads'
import { addLead } from '@/domain/leads/leadWrites'
import { useSession } from '@/domain/auth/SessionProvider'
import type { Lead } from '@/data/types'
import { blankLead, newLeadSchema } from './newLeadSchema'

export interface ProspectFormProps {
  onCancel: () => void
  onAdded: (id: string, name: string) => void
}

export function ProspectForm({ onCancel, onAdded }: ProspectFormProps) {
  const clients = useClients()
  const staff = useStaff()
  const navigate = useGo()
  const { me, can } = useSession()
  const leads = useLeads()
  const form = useZodForm(newLeadSchema, blankLead(me.id))
  const f = useWatch({ control: form.control, compute: (v) => v })
  const alert = useFormAlert()

  const dupeClient = clients.find((c) => sameCompany(f.co, c.n))
  const dupeLead = leads.find((l) => sameCompany(f.co, l.co))
  const mail = f.ce.trim().toLowerCase()
  const dupeMail = mail ? leads.find((l) => l.contacts.some((c) => (c.e || '').toLowerCase() === mail)) : undefined
  const leave = (go: () => void) => {
    onCancel()
    go()
  }
  const openLead = (id: string) => leave(() => navigate({ to: '/clients/prospects/$leadId', params: { leadId: id } }))

  return (
    <Form
      form={form}
      onSubmit={(d) => {
        const saved = addLead(me, {
          co: d.co,
          loc: d.loc || '—',
          st: d.st,
          own: d.own,
          flag: d.flag,
          deal: d.deal || undefined,
          contacts: [{ n: d.cn || '—', role: d.crole || 'Contact', e: d.ce, p: d.cp, main: true }],
          notes: [{ w: d.own, at: now(), t: d.note }],
        })
        if (saved.id === null) return alert.fail(saved.refused)
        onAdded(saved.id, d.co)
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      {dupeClient ? (
        <Banner
          tone="danger"
          margin="0 0 14px"
          title={<>{dupeClient.n} is already a client</>}
          action={
            <Btn variant="outline" size="sm" onClick={() => leave(() => navigate({ to: '/clients/$clientCode', params: { clientCode: dupeClient.n } }))}>
              Open the client
            </Btn>
          }
        >
          Worth checking before anyone cold-calls them.
        </Banner>
      ) : dupeLead ? (
        <Banner
          tone="warning"
          margin="0 0 14px"
          title={<>{dupeLead.co} is already a prospect</>}
          action={
            <Btn variant="outline" size="sm" onClick={() => openLead(dupeLead.id)}>
              Open it
            </Btn>
          }
        >
          <Chip kind={labelOf(LSTATUS, dupeLead.st)[1]}>{labelOf(LSTATUS, dupeLead.st)[0]}</Chip> · looked after by {whoName(dupeLead.own)} · last contact {leadAge(dupeLead)} days ago.
        </Banner>
      ) : null}
      {dupeMail && dupeMail !== dupeLead ? (
        <Banner
          tone="warning"
          margin="0 0 14px"
          title={<>That email is already on {dupeMail.co}</>}
          action={
            <Btn variant="outline" size="sm" onClick={() => openLead(dupeMail.id)}>
              Open it
            </Btn>
          }
        >
          The same person may work at both, or this is a duplicate.
        </Banner>
      ) : null}

      <Fields>
        <Field label="Company" hint="Required." wide name="co">
          <Input field id="np-co" placeholder="For example: Ridgeline Title" autoComplete="off" />
        </Field>
        <Field label="Where they are" name="loc" optional>
          <Input field id="np-loc" placeholder="City, state" />
        </Field>
        <Field label="Stage" name="st">
          <Select
            field
            id="np-st"
            options={Object.entries(LSTATUS)
              .filter(([k]) => !['won', 'lost'].includes(k))
              .map(([k, v]) => [k as Lead['st'], v[0]] as const)}
          />
        </Field>
        {can('pricing') ? (
          <Field label="Deal value (USD)" name="deal" optional>
            <Input field mono id="np-deal" inputMode="decimal" prefix="$" placeholder="0" />
          </Field>
        ) : null}
        <Field label="Looked after by" name="own">
          <Combobox
            field
            id="np-own"
            value={f.own}
            onChange={(v) => form.setValue('own', v, { shouldDirty: true })}
            options={staff.filter((s) => s.active !== false).map((s) => [s.id, s.n] as const)}
          />
        </Field>
        <Field label="Main contact" hint="A name or an email is required." name="cn">
          <Input field id="np-cn" placeholder="Name" />
        </Field>
        <Field label="What they do" name="crole" optional>
          <Input field id="np-cr" placeholder="For example: places the orders" />
        </Field>
        <Field label="Their email" name="ce" deps={['cn']}>
          <Input field id="np-ce" type="email" />
        </Field>
        <Field label="Their phone" name="cp" optional>
          <Input field id="np-cp" type="tel" />
        </Field>
        <Field label="What you know so far" name="note" wide hint={`Required. This first note starts the ${STALE_WARN}-day follow-up clock.`}>
          <Textarea field id="np-note" placeholder="How you met, what they need" />
        </Field>
        <Field layout="wrap" wide className="flex items-start gap-2.5 text-sm" label={<span><b>Flag for follow-up now</b><span className="block text-13 text-ink2">Otherwise amber after {STALE_WARN} days with no note, red after {STALE_BAD}.</span></span>}>
          <Checkbox field checked={f.flag} onChange={(e) => form.setValue('flag', e.target.checked, { shouldDirty: true })} />
        </Field>
      </Fields>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add prospect</Btn>
      </FormActions>
    </Form>
  )
}
