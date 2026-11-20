import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { RowActions } from '@/shared/ui/RowActions'
import { Field, Fields } from '@/shared/ui/Form'
import { Radio, Switch } from '@/shared/ui/Controls'
import { Card } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import {
  removeLeaveType,
  saveLeaveType,
  setLeavePolicy,
  typeInUse,
  useLeave,
  useLeavePolicy,
  useLeaveTypes,
} from '@/domain/leave/leaveStore'
import { useSession } from '@/domain/auth/SessionProvider'
import { annualOf } from '@/domain/leave/balance'
import { CLASHRULES } from '@/domain/leave/leave'
import type { LeavePolicy as Policy, LeaveType } from '@/data/types'
import { r2 } from '@/shared/lib/format'
import { NumberField } from './PolicyFields'
import { TypeForm } from './forms/TypeForm'
import { DataTable } from '@/shared/ui/DataTable'
import { useDraft } from '@/shared/hooks/useDraft'
import { DraftBar } from '@/shared/ui/DraftBar'

export function LeavePolicy() {
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const { me } = useSession()
  const saved = useLeavePolicy()
  const [fault, refuse] = useRefusal()
  const policyDraft = useDraft<Policy>(saved, (k, v) => setLeavePolicy(me, k, v), { daysPerMonth: 'Leave days per month', noticeDays: 'Notice normally expected', maxConsecutive: 'Longest single request', minCover: 'People who must stay working', clashRule: 'When a request would leave a department short' })
  const policy = policyDraft.value
  const types = useLeaveTypes()
  const requests = useLeave()
  const setPolicy = policyDraft.set
  const yearly = (t: LeaveType) => annualOf(t, saved.daysPerMonth)
  const follows = (t: LeaveType) => annualOf(t, saved.daysPerMonth + 1) !== yearly(t)
  const monthly = types.find(follows)?.n ?? 'leave'

  const editType = (existing?: LeaveType) =>
    openModal({
      title: existing ? `Edit ${existing.n}` : 'Add a leave type',
      body: (
        <TypeForm
          id="lt-form"
          initial={existing ? { ...existing, annual: yearly(existing) } : { k: '', n: '', annual: 0, carry: 0, enc: false, c: 'n', d: '' }}
          onSubmit={(held) => {
            const refused = saveLeaveType(me, held, existing?.k)
            if (refused) return refused
            closeModal()
            toast({ title: existing ? 'Leave type saved' : 'Leave type added', rec: held.n })
            return null
          }}
        />
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Cancel
          </Btn>
          <Btn submit form="lt-form">
            {existing ? 'Save type' : 'Add type'}
          </Btn>
        </>
      ),
    })

  const removeType = (t: LeaveType) =>
    ask({
      intent: 'loss',
      title: `Remove ${t.n}?`,
      body: 'People can no longer apply for it. Leave already taken stays on record.',
      confirm: `Remove ${t.n}`,
      cancel: `Keep ${t.n}`,
      onConfirm: () => {
        const refused = removeLeaveType(me, t.k)
        if (refused) throw new Refusal(refused)
        toast({ title: 'Leave type removed', rec: t.n })
      },
    })

  return (
    <>
      <SettingsSection
        title="Kinds of leave"
        sub="A quota change moves everyone’s balance from now. A kind already used cannot be removed."
        actions={
          <Btn size="sm" variant="outline" onClick={() => editType()}>
            Add a kind
          </Btn>
        }
      >
        <DataTable
          mobile="cards"
          noun="kinds of leave"
          min={680}
          cols={[
            { l: 'Kind', w: 160, f: 0, card: 'primary' },
            { l: 'Days a year', w: 96, f: 0, num: true },
            { l: 'Carried over', w: 116, f: 0, num: true, sort: false },
            { l: 'Rule', w: 240, f: 1 },
            { l: '', w: 64, f: 0, sort: false, pin: 'end' },
          ]}
          rows={types.map((t) => ({
            id: t.k,
            c: [
              { v: t.n, chip: t.c, s: follows(t) ? `${r2(saved.daysPerMonth)} day${saved.daysPerMonth === 1 ? '' : 's'} a month` : undefined },
              { v: yearly(t) || (t.k === 'co' ? 'Earned' : 'No limit'), mono: !!yearly(t), s: yearly(t) ? (follows(t) ? 'from the policy' : `${r2(yearly(t) / 12)} a month`) : undefined, sort: yearly(t) },
              { v: t.carry || 'None', mono: !!t.carry, s: t.enc ? 'rest paid out' : undefined, sort: t.carry },
              { v: t.d, small: true },
              {
                raw: (
                  <RowActions
                    name={t.n}
                    actions={[
                      { label: 'Edit', onSelect: () => editType(t) },
                      { label: 'Remove', danger: true, refused: typeInUse(requests, t.k), onSelect: () => removeType(t) },
                    ]}
                  />
                ),
              },
            ],
          }))}
          emptyText="No kind of leave yet, so nobody can apply for leave. Add the first one with Add a kind."
        />
      </SettingsSection>

      <SettingsSection title="Policy" sub="What a request must respect. The approver sees a warning when one does not.">
        <Card padded>
          <Fields>
            <NumberField invalid={policyDraft.bad === 'daysPerMonth'} id="lp-daysPerMonth" label="Leave days per month" value={policy.daysPerMonth} step={0.5} suffix="days a month" hint={`Each person earns this many ${monthly} days a month, in steps of 0.5. A person can have their own figure on their page.`} onChange={(v) => setPolicy('daysPerMonth', v)} />
            <NumberField invalid={policyDraft.bad === 'noticeDays'} id="lp-noticeDays" label="Notice normally expected" value={policy.noticeDays} suffix="days" hint="Shorter is allowed and shown to the approver as short notice." onChange={(v) => setPolicy('noticeDays', v)} />
            <NumberField invalid={policyDraft.bad === 'maxConsecutive'} id="lp-maxConsecutive" label="Longest single request" value={policy.maxConsecutive} suffix="days" hint="Beyond this the form says it needs a conversation, not just an approval." onChange={(v) => setPolicy('maxConsecutive', v)} />
            <NumberField invalid={policyDraft.bad === 'minCover'} id="lp-minCover" label="People who must stay working" value={policy.minCover} suffix="per department" hint="Counted for every day of the request." onChange={(v) => setPolicy('minCover', v)} />
          </Fields>
        </Card>
        <Fault text={fault} />
        <Field
          layout="wrap"
          className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm"
          label={
            <span>
              <b>Allow half days</b>
              <span className="block text-13">Without them people take a whole day they did not need.</span>
            </span>
          }
        >
          <Switch
            field
            checked={saved.halfDays}
            onChange={(on) => {
              if (refuse(setLeavePolicy(me, 'halfDays', on))) toast({ title: on ? 'Half days allowed' : 'Half days turned off', rec: 'Leave policy' })
            }}
          />
        </Field>
        <Field label="When a request would leave a department short" as="group">
          <div className="grid gap-2">
            {Object.entries(CLASHRULES).map(([k, v]) => (
              <Field
                key={k}
                layout="wrap"
                className={`flex items-start gap-3 rounded-ctl border px-3.5 py-3 text-sm ${policy.clashRule === k ? 'border-primary bg-accent-soft' : 'border-border'}`}
                label={
                  <span>
                    <b>{v[0]}</b>
                    <span className="block text-13">{v[1]}</span>
                  </span>
                }
              >
                <Radio field name="clashrule" checked={policy.clashRule === k} onChange={() => setPolicy('clashRule', k)} />
              </Field>
            ))}
          </div>
        </Field>
      </SettingsSection>
      <DraftBar drafts={[policyDraft]} onSaved={() => toast({ title: 'Leave policy saved' })} />
    </>
  )
}
