import { useState } from 'react'
import { removePtBands, setPtBands, usePayCfg } from '@/domain/company/company'
import { inr } from '@/domain/company/money'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { bandLines, draftOf, readBands, type BandDraft } from '@/domain/payroll/ptBands'
import { ptStateOf } from '@/domain/payroll/structure'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { stateOptions } from '@/shared/lib/indianStates'
import { Btn, IconButton } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Select } from '@/shared/ui/Controls'
import { Fault } from '@/shared/ui/Fault'
import { Field } from '@/shared/ui/Form'
import { Icon } from '@/shared/ui/Icon'
import { Input } from '@/shared/ui/Input'
import { Inline, Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'

function BandsForm({ state, taken, onDone, onCancel }: { state: string | null; taken: readonly string[]; onDone: (state: string) => void; onCancel: () => void }) {
  const { me } = useSession()
  const pay = usePayCfg()
  const start = draftOf(state ? (pay.ptStates[state] ?? null) : null)
  const [where, setWhere] = useState(state ?? '')
  const [rows, setRows] = useState<BandDraft[]>(start.rows)
  const [top, setTop] = useState(start.top)
  const [problem, setProblem] = useState<string | null>(null)
  const open = stateOptions('').filter(([s]) => !taken.includes(s))
  const edit = (i: number, patch: Partial<BandDraft>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)))
  const save = () => {
    if (!where) return setProblem('Choose the state these bands are for.')
    const read = readBands(rows, top)
    if ('problem' in read) return setProblem(read.problem)
    const refused = setPtBands(me, where, read.bands)
    if (refused) return setProblem(refused)
    onDone(where)
  }
  return (
    <div className="grid gap-4">
      {state ? null : (
        <Field label="State">
          <Select field value={where} onChange={setWhere} options={open} />
        </Field>
      )}
      <Note margin={0}>A band is a monthly salary and what is taken under it. List them from the lowest salary up.</Note>
      <div className="grid gap-2">
        {rows.map((row, i) => (
          <Inline key={i} gap={8}>
            <span className="text-sm">Under</span>
            <Input label={`Band ${i + 1}, salary it stops under`} mono inputMode="numeric" className="w-32" prefix={pay.sym} value={row.below} onChange={(e) => edit(i, { below: e.target.value })} />
            <span className="text-sm">take</span>
            <Input label={`Band ${i + 1}, amount a month`} mono inputMode="numeric" className="w-28" prefix={pay.sym} value={row.amount} onChange={(e) => edit(i, { amount: e.target.value })} />
            <IconButton size="sm" variant="ghost" label={`Remove band ${i + 1}`} onClick={() => setRows(rows.filter((_, n) => n !== i))}>
              <Icon name="x" />
            </IconButton>
          </Inline>
        ))}
        <div>
          <Btn size="sm" variant="outline" onClick={() => setRows([...rows, { below: '', amount: '' }])}>
            Add a band
          </Btn>
        </div>
      </div>
      <Field label={rows.length ? 'From there up, take' : 'At every salary, take'} hint="A month. Enter 0 for none.">
        <Input field mono inputMode="numeric" className="w-36" prefix={pay.sym} value={top} onChange={(e) => setTop(e.target.value)} />
      </Field>
      <Fault text={problem} />
      <Inline gap={8}>
        <Btn onClick={save}>{state ? 'Save bands' : 'Add state'}</Btn>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
      </Inline>
    </div>
  )
}

export function PtBandsCard() {
  const { me } = useSession()
  const pay = usePayCfg()
  const staff = useStaff()
  const { openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const states = Object.keys(pay.ptStates).sort((a, b) => (a === pay.ptState ? -1 : b === pay.ptState ? 1 : a.localeCompare(b)))
  const peopleIn = (state: string) => staff.filter((p) => p.active !== false && ptStateOf(p, pay) === state).length
  const unbanded = [...new Set(staff.filter((p) => p.active !== false).map((p) => ptStateOf(p, pay)))].filter((s) => !pay.ptStates[s])
  const edit = (state: string | null) =>
    openModal({
      title: state ? `Professional tax in ${state}` : 'Add a state’s professional tax',
      body: (
        <BandsForm
          state={state}
          taken={states}
          onCancel={closeModal}
          onDone={(saved) => {
            closeModal()
            toast({ title: `${saved} bands saved`, rec: 'Pay settings' })
          }}
        />
      ),
    })
  return (
    <SettingsSection
      title="Professional tax by state"
      sub="Each person pays by the state they work in. A state with no bands here takes none."
      actions={
        <Btn size="sm" variant="outline" onClick={() => edit(null)}>
          ＋ Add a state
        </Btn>
      }
    >
      {unbanded.length ? (
        <Note margin={0}>
          <b>No bands set for {unbanded.join(', ')}.</b> People working there pay no professional tax until you add them.
        </Note>
      ) : null}
      <Card>
        <List bare>
          {states.map((state) => (
            <ListItem
              key={state}
              title={
                <Inline gap={8}>
                  {state}
                  {state === pay.ptState ? <Chip kind="b">Company’s state</Chip> : null}
                </Inline>
              }
              detail={`${bandLines(pay.ptStates[state] ?? { slabs: [], top: 0 }, inr).join(' · ')} · ${peopleIn(state)} ${peopleIn(state) === 1 ? 'person' : 'people'}`}
              right={
                <Inline gap={6}>
                  <Btn size="sm" variant="outline" onClick={() => edit(state)}>
                    Edit
                  </Btn>
                  {state === pay.ptState ? null : (
                    <Btn size="sm" variant="destructive" onClick={() => refuse(removePtBands(me, state)) && toast({ title: `${state} bands removed`, rec: 'Pay settings' })}>
                      Remove
                    </Btn>
                  )}
                </Inline>
              }
            />
          ))}
        </List>
      </Card>
      <Fault text={fault} />
    </SettingsSection>
  )
}
