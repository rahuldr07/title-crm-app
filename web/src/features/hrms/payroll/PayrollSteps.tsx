import { Fragment, useId, useState, type ReactNode } from 'react'
import { Held } from '@/shared/ui/Held'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { Steps, type Step } from '@/shared/ui/Steps'
import { useGo } from '@/shared/hooks/useGo'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { useVariant } from '@/shared/lib/appearance'
import { payrollSteps, STEP_COUNT, stepCopy, stepNumber, type CopyFacts, type PayStage, type PayStep } from './runChecklist'

export function PayrollSteps({ facts, stage, reviewed, bodies }: { facts: CopyFacts; stage: PayStage; reviewed: boolean; bodies: Partial<Record<PayStep, ReactNode>> }) {
  const reference = useVariant() === 'reference'
  const copy = stepCopy(facts, reference)
  const steps = payrollSteps(stage, reviewed).map((s): Step => {
    const body = bodies[s.id]
    const c = copy[s.id]
    return { ...s, title: s.state === 'done' ? c.doneTitle : c.title, text: s.state === 'done' ? c.done : reference || s.state === 'now' ? c.text : '', ...(body ? { body } : {}) }
  })
  if (!reference)
    return (
      <div className="mt-(--stack)">
        <Steps label={`Payroll for ${facts.month}`} steps={steps} />
      </div>
    )
  return (
    <Card outline padded className="mt-(--stack)">
      <h2 className="tf-heading mb-4">Payroll run — {facts.month}</h2>
      <Steps label={`Payroll for ${facts.month}`} steps={steps} status />
    </Card>
  )
}

const LINE_TONE = { bad: 'text-danger-text', warn: 'text-warning-text' } as const

export function RunStatus({ facts, step, line, action }: { facts: CopyFacts; step: PayStep | null; line: { text: string; tone: 'bad' | 'warn' | null } | null; action?: ReactNode }) {
  const reference = useVariant() === 'reference'
  const title = step ? `Step ${stepNumber(step)} of ${STEP_COUNT} · ${stepCopy(facts, reference)[step].title}` : `All ${STEP_COUNT} steps done · ${facts.month} is paid`
  return (
    <Card padded className={reference ? 'mt-(--stack) bg-accent-soft' : 'mb-(--stack)'}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_18rem]">
          <h2 className="tf-heading">{title}</h2>
          {line ? <p className={`mt-1 text-sm ${line.tone ? LINE_TONE[line.tone] : 'text-ink2'}`}>{line.text}</p> : null}
        </div>
        {action}
      </div>
    </Card>
  )
}

export function StepPrimary({ step, label, busy, onPress }: { step: PayStep | null; label: string | null; busy?: boolean; onPress: () => void }) {
  if (!step || !label) return null
  return (
    <Held>
      <Btn busy={!!busy} onClick={onPress}>
        {label}
      </Btn>
    </Held>
  )
}

export function PayFigures({ items }: { items: [title: string, value: ReactNode, detail: string][] }) {
  return (
    <Kpis label="This month’s figures">
      {items.map(([title, value, detail]) => (
        <Kpi key={title} title={title} value={value} detail={detail} />
      ))}
    </Kpis>
  )
}

export function RulesLine() {
  const go = useGo()
  return (
    <Note top={12}>
      The rules behind these figures are in{' '}
      <LinkButton onClick={() => go({ to: '/settings/$section', params: { section: 'pay' } })}>Settings › Pay settings</LinkButton>.
    </Note>
  )
}

export interface CheckRow {
  key: string
  title: string
  detail: string
  bad: boolean
  fix?: { label: string; onPress: () => void } | undefined
  list?: CheckRow[] | undefined
}

const mark = (bad: boolean) => (
  <span className={`${bad ? 'text-danger-text' : 'text-warning-text'} text-base`}>
    <span aria-hidden="true">{bad ? '⚑' : '◷'}</span>
    <span className="sr-only">{bad ? 'Stops the bank file:' : 'Check:'}</span>
  </span>
)

const fixOf = (r: CheckRow) =>
  r.fix ? (
    <Btn variant="outline" size="sm" onClick={r.fix.onPress}>
      {r.fix.label}
    </Btn>
  ) : undefined

export function CheckList({ rows, empty }: { rows: CheckRow[]; empty: string }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!rows.length) return <Empty good title="Nothing unusual this month">{empty}</Empty>
  return (
    <List>
      {rows.map((r) => (
        <Fragment key={r.key}>
          <ListItem
            wrap
            icon={mark(r.bad)}
            title={r.title}
            detail={r.detail}
            right={
              r.list ? (
                <Held>
                  <Btn variant="outline" size="sm" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>
                    {open === r.key ? 'Hide who' : 'Show who'}
                  </Btn>
                </Held>
              ) : (
                fixOf(r)
              )
            }
          />
          {open === r.key ? r.list?.map((x) => <ListItem wrap key={x.key} icon={mark(x.bad)} title={x.title} right={fixOf(x)} />) : null}
        </Fragment>
      ))}
    </List>
  )
}

export function PublishBody({ register }: { register: () => void }) {
  const go = useGo()
  return (
    <div className="flex flex-wrap gap-2">
      <Btn variant="outline" size="sm" onClick={() => go({ to: '/payroll', search: { part: 'payslips' } })}>
        See the payslips
      </Btn>
      <Btn variant="ghost" size="sm" onClick={register}>
        All of them in the register
      </Btn>
    </div>
  )
}

export interface FileChoice {
  label: string
  blocked: boolean
  onPress: () => void
}

export function FileRow({ files, why, busy, note }: { files: FileChoice[]; why: string | null; busy?: boolean; note?: string }) {
  const id = useId()
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {files.map((f) => (
          <Btn
            key={f.label}
            variant="outline"
            size="sm"
            busy={!!busy}
            {...(f.blocked ? { 'aria-disabled': true, 'aria-describedby': id } : {})}
            onClick={f.blocked ? undefined : f.onPress}
          >
            {f.label}
          </Btn>
        ))}
      </div>
      {why ? (
        <Note id={id} top={10}>
          {why}
        </Note>
      ) : null}
      {note ? <Note top={why ? 4 : 10}>{note}</Note> : null}
    </>
  )
}
