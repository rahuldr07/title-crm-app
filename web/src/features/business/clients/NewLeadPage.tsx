import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useFormContext, useWatch } from 'react-hook-form'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields, Form, FormAlert, SaveState } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Combobox } from '@/shared/ui/Combobox'
import { Checkbox, Input, Select, Textarea } from '@/shared/ui/Controls'
import { Inline } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { LSTATUS } from '@/data/budget'
import { whoName, useStaff } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { clientFigures } from '@/domain/invoices/billing'
import { invoicesNow } from '@/domain/invoices/invoices'
import { labelOf, money, TZ } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { leadAge, sameCompany, useLeads } from '@/domain/leads/leads'
import { addLead } from '@/domain/leads/leadWrites'
import { useSession } from '@/domain/auth/SessionProvider'
import type { Lead } from '@/data/types'
import { ServerNewLead } from './ServerNewLead'
import { useLeadBook } from '@/domain/leads/leadBook'
import { blankLead, newLeadSchema, type NewLeadInput } from './newLeadSchema'
import { Banner } from '@/shared/ui/Banner'

const NOTE_STARTERS = [
  'Cold email sent, no reply yet.',
  'Enquired through the website.',
  'Referred by an existing client.',
  'Met at a conference, wants a call.',
  'Called in, sending a sample.',
]

const Heading = ({ children }: { children: string }) => <h2 className="mb-3 text-base font-semibold">{children}</h2>

const Side = ({ children }: { children: string }) => <h2 className="mb-2 text-sm font-semibold">{children}</h2>

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: string }) {
  return (
    <Inline align={false} gap={8}>
      <span className={warn ? 'text-warning-text' : ok ? 'text-success-text' : 'text-foreground'}>{warn ? '!' : ok ? '✓' : '○'}</span>
      <span>{children}</span>
    </Inline>
  )
}

function FirstNote() {
  const { register, setValue, getValues, formState } = useFormContext<NewLeadInput>()
  const { toast } = useUi()
  const noteError = formState.errors.note?.message
  const put = (text: string) => setValue('note', text, { shouldDirty: true, shouldValidate: true })
  const start = (s: string) => {
    const was = getValues('note')
    const box = document.getElementById('nl-note')
    const at = box instanceof HTMLTextAreaElement && document.activeElement === box ? box.selectionStart : was.length
    const before = was.slice(0, at).trimEnd()
    const after = was.slice(at).trimStart()
    put([before, s, after].filter(Boolean).join(' '))
    if (was.trim()) toast({ title: 'Starter added to your note', action: { label: 'Undo', undo: true, on: () => put(was) } })
  }
  return (
    <Card padded top={16}>
      <Heading>What you know so far</Heading>
      <div id="nl-note-hint" className="tf-help mb-2">Required. Becomes the first note.</div>
      <Textarea
        label="What you know so far"
        id="nl-note"
        aria-invalid={!!noteError}
        aria-describedby={noteError ? 'nl-note-hint nl-note-error' : 'nl-note-hint'}
        placeholder="How you came across them, what was said, what you promised"
        {...register('note')}
      />
      {noteError ? (
        <div id="nl-note-error" className="mt-1 text-13 text-danger-text">
          {noteError}
        </div>
      ) : null}
      <Inline align={false} wrap gap={7} className="mt-2.5">
        {NOTE_STARTERS.map((s) => (
          <Btn key={s} variant="outline" size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => start(s)}>
            {s}
          </Btn>
        ))}
      </Inline>
    </Card>
  )
}

function NewLead() {
  const clients = useClients()
  const staff = useStaff()
  const navigate = useGo()
  const { toast } = useUi()
  const { me, can } = useSession()
  const leads = useLeads()
  const form = useZodForm(newLeadSchema, blankLead(me.id))
  const f = useWatch({ control: form.control, compute: (v) => v })
  const alert = useFormAlert()

  const dupeClient = clients.find((c) => sameCompany(f.co, c.n))
  const dupeFigures = dupeClient && can('pricing') ? clientFigures(dupeClient, invoicesNow(clients)) : null
  const dupeLead = leads.find((l) => sameCompany(f.co, l.co))
  const mail = f.ce.trim().toLowerCase()
  const dupeMail = mail
    ? leads.find((l) => l.contacts.some((c) => (c.e || '').toLowerCase() === mail))
    : undefined

  return (
    <>
      <PageHead
        band
        parent={{ to: '/clients', search: { part: 'prospects' }, label: 'Leads' }}
        title="Add a lead"
      />

      <FormAlert alert={alert} />

      {dupeClient ? (
        <Banner tone="danger" title={<>{dupeClient.n} is already a client</>} action={<><Btn
              variant="outline"
              size="sm"
              onClick={() =>
                navigate({ to: '/clients/$clientCode', params: { clientCode: dupeClient.n } })
              }
            >
              Open the client
            </Btn></>}>{dupeFigures ? `${dupeFigures.orders.toLocaleString()} orders, ${money(dupeFigures.invoiced)} invoiced. ` : ''}Worth
            checking before anyone cold-calls them.</Banner>
      ) : dupeLead ? (
        <Banner tone="warning" title={<>{dupeLead.co} is already on the leads list</>} action={<><Btn
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: '/clients/prospects/$leadId', params: { leadId: dupeLead.id } })}
            >
              Open it
            </Btn></>}><Chip kind={labelOf(LSTATUS, dupeLead.st)[1]}>{labelOf(LSTATUS, dupeLead.st)[0]}</Chip> · owned by{' '}
            {whoName(dupeLead.own)} · last contact {leadAge(dupeLead)} days ago.</Banner>
      ) : null}

      {dupeMail && dupeMail !== dupeLead ? (
        <Banner tone="warning" title={<>That email is already on {dupeMail.co}</>} action={<><Btn
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: '/clients/prospects/$leadId', params: { leadId: dupeMail.id } })}
            >
              Open it
            </Btn></>}>The same person may work at both, or this is a duplicate.</Banner>
      ) : null}

      <Form
        form={form}
        className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px]"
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
          toast({ title: `${d.co} added`, rec: d.co })
          navigate({ to: '/clients/prospects/$leadId', params: { leadId: saved.id } })
        }}
      >
        <div>
          <Card padded>
            <Heading>Company</Heading>
            <Fields>
              <Field label="Company name" hint="Required." wide name="co">
                <Input field id="nl-co" placeholder="e.g. Ridgeline Title Services" />
              </Field>
              <Field label="Location" name="loc">
                <Input field id="nl-loc" placeholder="City, state" />
              </Field>
              <Field label="Status" name="st">
                <Select
                  field
                  id="nl-st"
                  options={Object.entries(LSTATUS)
                    .filter(([k]) => !['won', 'lost'].includes(k))
                    .map(([k, v]) => [k as Lead['st'], v[0]] as const)}
                />
              </Field>
              {can('pricing') ? (
                <Field label="Deal value (USD)" name="deal">
                  <Input field mono id="nl-deal" inputMode="decimal" prefix="$" placeholder="0" />
                </Field>
              ) : null}
            </Fields>
          </Card>

          <Card padded top={16}>
            <Heading>Someone to contact</Heading>
            <Fields>
              <Field label="Contact name" hint="A name or an email is required." name="cn">
                <Input field id="nl-cn" />
              </Field>
              <Field label="Role" name="crole">
                <Input field id="nl-cr" placeholder="e.g. places the orders" />
              </Field>
              <Field label="Email" name="ce" deps={['cn']}>
                <Input field id="nl-ce" type="email" />
              </Field>
              <Field label="Phone" name="cp">
                <Input field id="nl-cp" type="tel" />
              </Field>
            </Fields>
          </Card>

          <FirstNote />
        </div>

        <aside>
          <Card padded className="sticky top-19">
            <Side>Owner</Side>
            <Combobox
              label="Lead owner"
              id="nl-own"
              value={f.own}
              onChange={(v) => form.setValue('own', v, { shouldDirty: true })}
              options={staff.filter((s) => s.active !== false).map((s) => [s.id, s.n] as const)}
            />

            <div className="mt-5">
              <Side>Follow-up</Side>
            </div>
            <Field
              layout="wrap"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 9,
                fontSize: 'var(--text-13)',
                padding: '10px 12px',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-ctl)',
                background: f.flag ? 'var(--warning-soft)' : 'var(--surface2)',
              }}
              label={
                <span>
                  <b>Flag it now</b>
                  <div className="text-13 text-foreground">
                    Otherwise amber after {STALE_WARN} days with no note, red after {STALE_BAD}.
                  </div>
                </span>
              }
            >
              <Checkbox
                field
                checked={f.flag}
                onChange={(e) => form.setValue('flag', e.target.checked, { shouldDirty: true })}
                className="-mt-0.5"
              />
            </Field>

            <div className="mt-5">
              <Side>Check</Side>
            </div>
            <div className="grid gap-1.5 text-13">
              <Check ok={!!f.co.trim()}>Company named</Check>
              <Check ok={!!(f.cn.trim() || f.ce.trim())}>Someone to reach</Check>
              <Check ok={!!f.note.trim()}>First note written</Check>
              <Check ok={!!f.co.trim() && !dupeClient && !dupeLead} warn={!!(dupeClient || dupeLead)}>
                {dupeClient ? 'Already a client' : dupeLead ? 'Already a lead' : f.co.trim() ? 'Not a duplicate' : 'Checked once named'}
              </Check>
            </div>

            <Btn submit className="w-full mt-4.5">
              Add lead
            </Btn>
            <Btn
              variant="outline"
              className="w-full mt-2"
              onClick={() => navigate({ to: '/clients', search: { part: 'prospects' } })}
            >
              Cancel
            </Btn>
            <SaveState zone={TZ} />
          </Card>
        </aside>
      </Form>
    </>
  )
}

export default function NewLeadRoute() {
  const server = useLeadBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="New lead" needs={['leads.view']} connected={server} server={<ServerNewLead />} seed={<NewLead />} />
    </RequireCap>
  )
}
