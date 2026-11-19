import { useState } from 'react'
import { Refusal } from '@/shared/lib/refusal'
import { now } from '@/shared/lib/clock'
import { fmtTime } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { defaultRule, isDefaultRule } from '@/domain/assignment/sla'
import { removeSla, setSlaHours, useSla } from '@/domain/assignment/turnaround'
import { AddSlaForm } from '@/features/configure/company/forms/AddSlaForm'
import { underPromised } from '@/domain/company/setup'
import { DataTable } from '@/shared/ui/DataTable'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { Input } from '@/shared/ui/Controls'
import { bookRefusal, useBook, useProducts } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'

export function ClientPromise({ id }: { id: string }) {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const sla = useSla()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const { server } = useBook()
  const writes = useBookWrites()
  const products = useProducts()

  const fb = defaultRule(sla)
  const under = underPromised(sla, products)
  const mayManage = (): string | null =>
    server ? bookRefusal('manageWorkflow', 'settings.workflow.manage', 'Changing turnaround and SLA settings') : null

  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const settle = (refused: string | null) => {
    refuse(refused)
    if (!refused) setSavedAt(now())
  }

  const setHours = async (i: number, typed: string) => {
    const rule = sla[i]
    if (rule && String(rule.h) === typed.trim()) return
    if (!server) return settle(setSlaHours(me, i, typed))
    if (!rule?.id) return refuse(mayManage() ?? 'That rule is not on the server, so it cannot be changed here.')
    const h = parseInt(typed, 10)
    if (!(h >= 1 && h <= 720)) return refuse('A promise is between 1 and 720 hours.')
    settle(mayManage() ?? (await writes.setRuleHours(rule.id, h)))
  }

  const addRule = () =>
    openModal({
      title: 'Add a turnaround rule',
      body: <AddSlaForm onCancel={closeModal} onDone={(m) => { closeModal(); toast(m) }} />,
    })

  const confirmRemove = (i: number) => {
    const r = sla[i]
    if (!r) return
    ask({
      intent: 'loss',
      title: 'Remove this rule?',
      body: `${r.cl} · ${r.pr} is promised in ${r.h}h. Without it, those orders fall back to ${fb.h}h.`,
      confirm: 'Remove the rule',
      cancel: 'Keep it',
      onConfirm: async () => {
        const refused = server ? (mayManage() ?? (r.id ? await writes.removeRule(r.id) : null)) : removeSla(me, i)
        if (refused) throw new Refusal(refused)
        toast({ title: 'Rule removed', rec: `${r.cl} · ${r.pr}` })
      },
    })
  }

  return (
    <SettingsSection
      id={id}
      title="Client promise"
      sub={`What each client is promised for each product. Every other order gets the ${fb.h}h fallback.`}
      actions={
        <Btn size="sm" variant="outline" onClick={addRule}>
          ＋ Add rule
        </Btn>
      }
    >
      <Fault text={fault} />

      {server ? (
        <Note margin={0}>
          The under-promise check is off: the server does not hold how long each product takes.
        </Note>
      ) : null}

      {under.length ? (
        <Banner
          tone="warning"
          title={`${under.length} product${under.length === 1 ? ' is' : 's are'} promised faster than ${
            under.length === 1 ? 'it takes' : 'they take'
          }`}
        >
          {under.map((p) => `${p.id} needs ${p.h}h`).join(', ')}, but the {fb.h}h fallback applies. Add a rule.
        </Banner>
      ) : null}

      <Card>
        <CardHead
          title="Turnaround by client and product"
          actions={
            <span className="text-13" role="status">
              {savedAt ? `Saved · ${fmtTime(savedAt)} ET` : 'Hours save when you leave the field'}
            </span>
          }
        />
        <DataTable
          frame={false}
          noun="rules"
          min={800}
          mobile="cards"
          cols={[
            { l: 'Client', w: 170, f: 0, sort: false, card: 'primary' },
            { l: 'Product', w: 150, f: 0, sort: false, card: 'secondary' },
            { l: 'Turnaround', sort: false, card: 'secondary' },
            { l: '', w: 110, f: 0, pin: 'end' },
          ]}
          rows={sla.map((s, i) => ({
            id: `${s.cl}-${s.pr}-${i}`,
            c: [
              isDefaultRule(s) ? { v: 'Every other order' } : { v: s.cl },
              { v: isDefaultRule(s) ? '—' : s.pr },
              {
                raw: (
                  <>
                    <Input
                      mono
                      type="number"
                      min={1}
                      max={server ? 720 : 336}
                      suffix="hours"
                      style={{ width: 128 }}
                      label={`Turnaround hours for ${s.cl} ${s.pr}`}
                      defaultValue={s.h}
                      key={`h-${i}-${s.h}`}
                      onBlur={(e) => void setHours(i, e.target.value)}
                    />
                  </>
                ),
              },
              {
                raw: isDefaultRule(s) ? (
                  <span className="text-13">the fallback</span>
                ) : (
                  <Btn variant="outline" size="sm" onClick={() => confirmRemove(i)}>
                    Remove
                  </Btn>
                ),
              },
            ],
          }))}
          emptyText="No turnaround rules, so no order can be given a due date. Add a rule with ＋ Add rule."
        />
      </Card>
    </SettingsSection>
  )
}
