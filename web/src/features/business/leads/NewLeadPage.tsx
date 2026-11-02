import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useFormContext, useWatch } from 'react-hook-form'
import { useGo } from '@/shared/hooks/useGo'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields, Form, FormAlert, SaveState } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Combobox } from '@/shared/ui/Combobox'
import { Checkbox, Input, Select, Textarea } from '@/shared/ui/Controls'
import { Inline, Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import { LSTATUS } from '@/data/budget'
import { whoName, useStaff } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { labelOf, money, TZ } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { addLead, leadAge, useLeads } from '@/domain/leads/leads'
import { useSession } from '@/domain/auth/SessionProvider'
import type { Lead } from '@/data/types'
import { ServerNewLead } from './ServerNewLead'
import { useLeadBook } from '@/domain/leads/leadBook'
import { blankLead, newLeadSchema, type NewLeadInput } from './newLeadSchema'

const NOTE_STARTERS = [
  'Cold email sent — no reply yet.',
  'Inbound enquiry through the website.',
  'Referred by an existing client.',
  'Met at a conference — asked us to follow up.',
  'Called in. Spoke briefly, sending a sample.',
]

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: string }) {
  return (
    <Inline align={false} gap={8}>
      <span className={warn ? 'warn' : ok ? 'ok' : 'gr'}>{warn ? '!' : ok ? '✓' : '○'}</span>
      <span>{children}</span>
    </Inline>
  )
}

function FirstNote() {
  const { register, setValue, formState } = useFormContext<NewLeadInput>()
  const noteError = formState.errors.note?.message
  return (
    <Card padded top={16}>
      <Label>What you know so far</Label>
      <Textarea
        label="What you know so far"
        id="nl-note"
        aria-invalid={!!noteError}
        aria-describedby={noteError ? 'nl-note-error' : undefined}
        placeholder="How you came across them, what was said, what you promised"
        {...register('note')}
      />
      {noteError ? (
        <div id="nl-note-error" className="mt-1 text-label text-bad">
          {noteError}
        </div>
      ) : null}
      <Inline align={false} wrap gap={7} className="mt-2.5">
        {NOTE_STARTERS.map((s) => (
          <Pill
            key={s}
            style={{ border: '1px solid var(--hair)' }}
            onClick={() => setValue('note', s, { shouldDirty: true, shouldValidate: true })}
          >
            {(s.split(/[—.]/)[0] ?? s).trim()}
          </Pill>
        ))}
      </Inline>
      <Note top={10}>
        This becomes the first note. The follow-up clock runs from it, so a lead with nothing
        recorded is a lead nobody will chase.
      </Note>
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
  const form = useZodForm(newLeadSchema, blankLead())
  const f = useWatch({ control: form.control, compute: (v) => v })
  const alert = useFormAlert()

  const q = f.co.trim().toLowerCase()
  const dupeClient = q
    ? clients.find((c) => c.n.toLowerCase().includes(q) || q.includes(c.n.toLowerCase()))
    : undefined
  const dupeLead = q
    ? leads.find((l) => l.co.toLowerCase().includes(q) || q.includes(l.co.toLowerCase()))
    : undefined
  const mail = f.ce.trim().toLowerCase()
  const dupeMail = mail
    ? leads.find((l) => l.contacts.some((c) => (c.e || '').toLowerCase() === mail))
    : undefined

  return (
    <>
      <PageHead
        parent={{ to: '/leads', label: 'Leads' }}
        title="Add a lead"
        sub="A company, someone to call, and what you already know. The note starts the follow-up clock."
      />

      <FormAlert alert={alert} />

      {dupeClient ? (
        <div className="bnr d">
          <span className="bi">⚑</span>
          <div>
            <div className="bt">{dupeClient.n} is already a client</div>
            {(dupeClient.orders ?? 0).toLocaleString()} orders, {money(dupeClient.total ?? 0)} invoiced. Worth
            checking before anyone cold-calls them.
          </div>
          <div className="ba">
            <Btn
              variant="outline"
              size="sm"
              onClick={() =>
                navigate({ to: '/clients/$clientCode', params: { clientCode: dupeClient.n } })
              }
            >
              Open the client
            </Btn>
          </div>
        </div>
      ) : dupeLead ? (
        <div className="bnr r">
          <span className="bi">⚑</span>
          <div>
            <div className="bt">{dupeLead.co} is already on the leads list</div>
            <Chip kind={labelOf(LSTATUS, dupeLead.st)[1]}>{labelOf(LSTATUS, dupeLead.st)[0]}</Chip> · owned by{' '}
            {whoName(dupeLead.own)} · last contact {leadAge(dupeLead)} days ago.
          </div>
          <div className="ba">
            <Btn
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: '/leads/$leadId', params: { leadId: dupeLead.id } })}
            >
              Open it
            </Btn>
          </div>
        </div>
      ) : null}

      {dupeMail && dupeMail !== dupeLead ? (
        <div className="bnr r">
          <span className="bi">✉</span>
          <div>
            <div className="bt">That email is already on {dupeMail.co}</div>
            The same person may work at both, or this is a duplicate.
          </div>
          <div className="ba">
            <Btn
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: '/leads/$leadId', params: { leadId: dupeMail.id } })}
            >
              Open it
            </Btn>
          </div>
        </div>
      ) : null}

      <Form
        form={form}
        className="two"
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
          toast(`${d.co} added`)
          navigate({ to: '/leads/$leadId', params: { leadId: saved.id } })
        }}
      >
        <div>
          <Card padded>
            <Label>Company</Label>
            <Fields>
              <Field label="Company name" wide name="co">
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
                  <Input field mono id="nl-deal" type="number" step="1" min="0" />
                </Field>
              ) : null}
            </Fields>
          </Card>

          <Card padded top={16}>
            <Label>Someone to contact</Label>
            <Fields>
              <Field label="Contact name" name="cn">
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
            <Note top={10}>
              One is enough to start. You can add the rest — the orders desk, whoever signs — once you
              know who they are.
            </Note>
          </Card>

          <FirstNote />
        </div>

        <aside>
          <Card padded className="sticky top-19">
            <Label>Owner</Label>
            <Combobox
              label="Lead owner"
              id="nl-own"
              value={f.own}
              onChange={(v) => form.setValue('own', v, { shouldDirty: true })}
              options={staff.filter((s) => s.active !== false).map((s) => [s.id, s.n] as const)}
            />
            <Note size="label" top={7}>
              Whoever will actually chase it.
            </Note>

            <div className="lb mt-5">
              Follow-up
            </div>
            <Field
              layout="wrap"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 9,
                fontSize: 'var(--t-small)',
                padding: '10px 12px',
                border: '1px solid var(--hair)',
                borderRadius: 'var(--r-md)',
                background: f.flag ? 'var(--flag)' : 'var(--tint)',
              }}
              label={
                <span>
                  <b>Flag it now</b>
                  <div className="sd gr text-label">
                    Surfaces it immediately rather than waiting for it to go quiet.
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
            <Note size="label" top={9}>
              Otherwise it turns amber on its own after {STALE_WARN} days with no note, red after{' '}
              {STALE_BAD}. Nothing to schedule.
            </Note>

            <div className="lb mt-5">
              Check
            </div>
            <div className="grid gap-1.5 text-small">
              <Check ok={!!f.co.trim()}>Company named</Check>
              <Check ok={!!(f.cn.trim() || f.ce.trim())}>Someone to reach</Check>
              <Check ok={!!f.note.trim()}>First note written</Check>
              <Check ok={!dupeClient && !dupeLead} warn={!!(dupeClient || dupeLead)}>
                {dupeClient ? 'Already a client' : dupeLead ? 'Already a lead' : 'Not a duplicate'}
              </Check>
            </div>

            <Btn submit className="w-full mt-4.5">
              Add lead
            </Btn>
            <Btn
              variant="outline"
              className="w-full mt-2"
              onClick={() => navigate({ to: '/leads' })}
            >
              Cancel
            </Btn>
            <SaveState zone={TZ} className="mt-2.5 text-center" />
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
