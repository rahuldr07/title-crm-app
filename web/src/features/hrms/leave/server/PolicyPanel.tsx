import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Checkbox, Select, Switch } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields } from '@/shared/ui/Form'
import { KeyValues } from '@/shared/ui/DetailList'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useServerDraft } from '@/shared/hooks/useDraft'
import { Fault } from '@/shared/ui/Fault'
import { List, ListItem } from '@/shared/ui/List'
import { Inline, Note } from '@/shared/ui/Layout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { ACCRUAL, COVER_MODE, WEEKDAY_BITS, daysText, offDays, policyBody, policyInput, policyProblem, type PolicyInput } from '@/domain/leave/leave.map'
import type { CoverModeCode, WireLeavePolicy } from '@/domain/leave/leave.api'
import { blockedBy } from '@/shared/lib/buttonProps'
import { AdjustForm, CoverRuleForm, MONTHS, TypeForm } from './PolicyForms'

const mono = (v: React.ReactNode) => <span className="font-mono tabular-nums">{v}</span>

type Typed = 'daysPerMonth' | 'notice' | 'longest' | 'backdate' | 'cover' | 'threshold' | 'window' | 'maxDays' | 'compHalf' | 'compFull'
type Toggle = 'half'

const TOGGLES: [Toggle, string][] = [
  ['half', 'Allow half days'],
]

function PolicyRead({ p }: { p: WireLeavePolicy }) {
  return (
    <SettingsSection title="Policy" sub="Only someone who manages leave can change these.">
      <KeyValues
        rows={[
          ['Leave year starts', MONTHS[p.year_start_month - 1]],
          ['Leave days per month', p.days_per_month],
          ['Notice expected', `${p.notice_days} days`],
          ['Longest request', `${p.longest_request_days} days`],
          ['Filing after the fact', `${p.backdate_days} days`],
          ['Minimum working', `${p.minimum_cover} per department · ${COVER_MODE[p.cover_mode][0]}`],
          ['Weekly offs without a roster', offDays(p.weekly_off_mask).join(', ') || 'None'],
          ['Half days', p.allows_half_days ? 'Allowed' : 'Not allowed'],
          ['Absence pattern flag', `${p.pattern_threshold} absences of up to ${p.pattern_max_days} days in ${p.pattern_window_days} days`],
          ['Compensatory day needs', `${p.comp_half_minutes} minutes for a half · ${p.comp_full_minutes} for a full day`],
        ]}
      />
    </SettingsSection>
  )
}

function PolicyEdit({ p }: { p: WireLeavePolicy }) {
  const writes = useLeaveWrites()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const saved = policyInput(p)
  const send = async (v: PolicyInput) => policyProblem(v) ?? (await writes.policy(policyBody(v, p.version))).error
  const draft = useServerDraft(saved, send, () => toast({ title: 'Leave policy saved', rec: 'Leave policy' }))
  const v = draft.value
  const now = (next: PolicyInput, title: string) =>
    void send(next).then((no) => {
      if (refuse(no)) toast({ title, rec: 'Leave policy' })
    })
  const num = (k: Typed, label: string, unit: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <Inline gap={8}>
        <Input field mono inputMode={k === 'daysPerMonth' ? 'decimal' : 'numeric'} className="w-24" value={v[k]} onChange={(e) => draft.set(k, e.target.value)} />
        <span className="text-13">{unit}</span>
      </Inline>
    </Field>
  )
  const switchRow = (label: string, checked: boolean, flip: (on: boolean) => void) => (
    <Field key={label} layout="wrap" className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm" label={<b>{label}</b>}>
      <Switch field checked={checked} onChange={flip} />
    </Field>
  )
  return (
    <>
      <SettingsSection title="Policy" sub="What a request must respect.">
        <Card padded>
          <Fields>
            <Field label="The leave year starts in">
              <Select field value={v.yearStart} onChange={(x) => draft.set('yearStart', x)} options={MONTHS.map((m, i) => [String(i + 1), m] as const)} />
            </Field>
            {num('daysPerMonth', 'Leave days per month', 'days a month', 'Each person earns this many days a month of the kind of leave earned monthly (Casual leave to start), in steps of 0.5. A person can have their own figure on their page.')}
            {num('notice', 'Notice normally expected', 'days', 'Shorter is allowed and shown as short notice.')}
            {num('longest', 'Longest single request', 'days')}
            {num('backdate', 'Filed after the fact, at most', 'days')}
          </Fields>
        </Card>
        <Fault text={fault} />
        {TOGGLES.map(([k, label]) => switchRow(label, saved[k], (on) => now({ ...saved, [k]: on }, `${label}: ${on ? 'on' : 'off'}`)))}
        <Field label="Weekly offs without a roster" hint="Leave counts working days only: a rostered person's own days off and the holidays are never taken." as="group">
          <span className="flex flex-wrap gap-4">
            {WEEKDAY_BITS.map((d, i) => (
              <Checkbox key={d} label={d} checked={saved.offs[i] ?? false} onChange={(e) => now({ ...saved, offs: saved.offs.map((x, j) => (j === i ? e.target.checked : x)) }, `${d} ${e.target.checked ? 'is now' : 'is no longer'} a weekly off`)} />
            ))}
          </span>
        </Field>
      </SettingsSection>
      <SettingsSection title="Department cover" sub="How many people must stay working while someone is away. A department can have its own rule.">
        <Card padded>
          <Fields>
            {num('cover', 'People who must stay working', 'per department', 'The approver sees a warning below this.')}
            <Field label="When cover would fall short">
              <Select field value={v.mode} onChange={(x) => draft.set('mode', x)} options={(Object.keys(COVER_MODE) as CoverModeCode[]).map((k) => [k, COVER_MODE[k][0]] as const)} />
            </Field>
          </Fields>
        </Card>
      </SettingsSection>
      <SettingsSection title="Absence patterns" sub="Short absences that repeat are flagged for a conversation, not refused.">
        <Card padded>
          <Fields>
            {num('threshold', 'Absences that raise a flag', 'absences')}
            {num('window', 'Looked back over', 'days')}
            {num('maxDays', 'Longest absence counted', 'days')}
          </Fields>
        </Card>
      </SettingsSection>
      <SettingsSection title="Compensatory days" sub="Working a rest day or a holiday this long earns a day off to claim.">
        <Card padded>
          <Fields>
            {num('compHalf', 'A half day needs', 'minutes worked')}
            {num('compFull', 'A full day needs', 'minutes worked')}
          </Fields>
        </Card>
      </SettingsSection>
      <DraftBar drafts={[draft]} busy={draft.saving} />
    </>
  )
}

export function PolicyPanel() {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()
  const refused = leaveRefusal(book, 'Changing the leave policy', 'manage', 'policy')
  const p = book.policy
  const done = (m: ToastSpec) => {
    closeModal()
    toast(m)
  }
  const open = (title: string, body: React.ReactNode) => openModal({ title, body })

  const retire = (id: string, name: string) =>
    ask({
      intent: 'loss',
      title: `Retire ${name}?`,
      body: 'People can no longer apply for it.',
      confirm: `Retire ${name}`,
      cancel: `Keep ${name}`,
      onConfirm: async () => {
        const o = await writes.retireType(id)
        if (o.error) throw new Refusal(o.error)
        toast({ title: `${name} retired`, rec: name })
      },
    })

  return (
    <>
      <Fault text={fault} />
      <SettingsSection
        title="Kinds of leave"
        actions={
          <>
            {book.types.length ? null : (
              <Btn
                size="sm"
                variant="outline"
                {...blockedBy(refused)}
                busy={busy}
                onClick={() =>
                  void writes.defaults().then((o) => {
                    if (refuse(o.error)) toast({ title: 'Default kinds of leave added', rec: 'Leave policy' })
                  })
                }
              >
                Install defaults
              </Btn>
            )}
            <Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => open('Add a kind of leave', <TypeForm type={null} onDone={done} onCancel={closeModal} />)}>
              Add a kind
            </Btn>
          </>
        }
      >
        {book.types.length ? (
          <List>
            {book.types.map((t) => (
              <ListItem
                key={t.id}
                title={t.name}
                detail={`${t.is_comp_off ? 'Earned by working a rest day' : `${daysText(t.days_per_year)} days a year, ${ACCRUAL[t.accrual].toLowerCase()}`}${t.code === 'paid' && t.accrual === 'monthly' ? ' (set by Leave days per month)' : ''} · ${t.paid ? 'paid' : 'unpaid'}${t.in_use ? ' · in use' : ''}`}
                right={
                  <span className="flex gap-2">
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => open('Edit kind of leave', <TypeForm type={t} onDone={done} onCancel={closeModal} />)}>
                      Edit
                    </Btn>
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} busy={busy} onClick={() => retire(t.id, t.name)}>
                      Retire
                    </Btn>
                  </span>
                }
              />
            ))}
          </List>
        ) : (
          <Note margin={0}>No kinds of leave exist yet. Install the defaults, or add your own.</Note>
        )}
      </SettingsSection>

      {!p ? (
        <SettingsSection title="Policy">
          <Note margin={0}>The policy could not be read from the server. Reload to try again.</Note>
        </SettingsSection>
      ) : refused ? (
        <PolicyRead p={p} />
      ) : (
        <PolicyEdit p={p} />
      )}

      <SettingsSection title="Department rules" sub="A department without its own rule follows the company’s." actions={<Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => open('Department cover rule', <CoverRuleForm onDone={done} onCancel={closeModal} />)}>Set a rule</Btn>}>
        {book.coverRules.length ? (
          <List>
            {book.coverRules.map((c) => (
              <ListItem key={c.department_id} title={c.department_name} detail={COVER_MODE[c.cover_mode][1]} right={mono(`${c.minimum_cover} · ${COVER_MODE[c.cover_mode][0]}`)} />
            ))}
          </List>
        ) : (
          <Note margin={0}>Every department follows the company rule.</Note>
        )}
      </SettingsSection>

      <SettingsSection
        title="Adjust a balance"
        sub="Adds or takes away days from one person’s balance, with a reason that stays on record."
        actions={<Btn size="sm" variant="outline" {...blockedBy(refused, book.types.filter((t) => !t.is_comp_off && t.accrual !== 'none').length === 0 && 'No kind of leave accrues, so there is no balance to adjust.')} onClick={() => open('Adjust a balance', <AdjustForm onDone={done} onCancel={closeModal} />)}>Adjust</Btn>}
      />
    </>
  )
}
