import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { ACCRUAL, COVER_MODE, daysText, offDays } from '@/domain/leave/leave.map'
import { blockedBy } from '@/shared/lib/buttonProps'
import { AdjustForm, CoverRuleForm, MONTHS, PolicyForm, TypeForm } from './PolicyForms'

const mono = (v: React.ReactNode) => <span className="font-mono tabular-nums">{v}</span>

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
      body: 'People can no longer apply for it. Leave already taken stays on record.',
      confirm: `Retire ${name}`,
      cancel: `Keep ${name}`,
      onConfirm: async () => {
        const o = await writes.retireType(id)
        if (o.error) throw new Refusal(o.error)
        refuse(null)
        toast({ title: `${name} retired`, rec: name })
      },
    })

  return (
    <>
      <Fault text={fault} />
      <Card>
        <CardHead title="The rules every request is judged against" actions={<Btn size="sm" {...blockedBy(refused, !p && 'The policy has not loaded yet.')} onClick={() => p && open('Leave policy', <PolicyForm now={p} onDone={done} onCancel={closeModal} />)}>Change</Btn>} />
        {p ? (
          <List bare>
            <ListItem title="Leave year starts" right={mono(MONTHS[p.year_start_month - 1])} />
            <ListItem title="Notice expected" right={mono(`${p.notice_days} days`)} />
            <ListItem title="Longest request" right={mono(`${p.longest_request_days} days`)} />
            <ListItem title="Filing after the fact" right={mono(`${p.backdate_days} days`)} />
            <ListItem title="Minimum working per department" detail={COVER_MODE[p.cover_mode][1]} right={mono(`${p.minimum_cover} · ${COVER_MODE[p.cover_mode][0]}`)} />
            <ListItem title="Weekly offs" right={mono(offDays(p.weekly_off_mask).join(', ') || 'none')} />
            <ListItem title="Half days" right={mono(p.allows_half_days ? 'allowed' : 'not allowed')} />
            <ListItem title="Absence pattern flag" detail={`${p.pattern_threshold} absences of up to ${p.pattern_max_days} days in ${p.pattern_window_days} days`} />
            <ListItem title="Compensatory day needs" right={mono(`${p.comp_half_minutes} min half · ${p.comp_full_minutes} min full`)} />
          </List>
        ) : (
          <CardBody>
            <Note>The policy could not be read from the server.</Note>
          </CardBody>
        )}
      </Card>

      <Card top={16}>
        <CardHead
          title="Kinds of leave"
          actions={
            <span className="flex gap-2">
              <Btn
                size="sm"
                variant="outline"
                {...blockedBy(refused, book.types.length > 0 && 'Defaults can only be installed on an empty list.')}
                busy={busy}
                onClick={() =>
                  void writes.defaults().then((o) => {
                    if (refuse(o.error)) toast({ title: 'Default kinds of leave added', rec: 'Leave policy' })
                  })
                }
              >
                Install defaults
              </Btn>
              <Btn size="sm" {...blockedBy(refused)} onClick={() => open('Add a kind of leave', <TypeForm type={null} onDone={done} onCancel={closeModal} />)}>＋ Add</Btn>
            </span>
          }
        />
        {book.types.length ? (
          <List bare>
            {book.types.map((t) => (
              <ListItem
                key={t.id}
                title={t.name}
                detail={`${t.is_comp_off ? 'Earned by working a rest day' : `${daysText(t.days_per_year)} days a year, ${ACCRUAL[t.accrual].toLowerCase()}`} · ${t.paid ? 'paid' : 'unpaid'}${t.in_use ? ' · in use' : ''}`}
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
          <CardBody>
            <Note>No kinds of leave exist yet. Install the defaults, or add your own.</Note>
          </CardBody>
        )}
      </Card>

      <Card top={16}>
        <CardHead title="Department cover rules" actions={<Btn size="sm" {...blockedBy(refused)} onClick={() => open('Department cover rule', <CoverRuleForm onDone={done} onCancel={closeModal} />)}>Set a rule</Btn>} />
        {book.coverRules.length ? (
          <List bare>
            {book.coverRules.map((c) => (
              <ListItem key={c.department_id} title={c.department_name} detail={COVER_MODE[c.cover_mode][1]} right={mono(`${c.minimum_cover} · ${COVER_MODE[c.cover_mode][0]}`)} />
            ))}
          </List>
        ) : (
          <CardBody>
            <Note>Every department follows the company rule.</Note>
          </CardBody>
        )}
      </Card>

      <Card top={16}>
        <CardHead title="Adjust a balance" actions={<Btn size="sm" {...blockedBy(refused, book.types.filter((t) => !t.is_comp_off && t.accrual !== 'none').length === 0 && 'No kind of leave accrues, so there is no balance to adjust.')} onClick={() => open('Adjust a balance', <AdjustForm onDone={done} onCancel={closeModal} />)}>Adjust</Btn>} />
        <CardBody>
          <Note>Adds or takes away days from one person’s balance, with a reason that stays on record.</Note>
        </CardBody>
      </Card>
    </>
  )
}
