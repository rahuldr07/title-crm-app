import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { NextStep } from '@/domain/orders/nextStep'
import type { EditedOrder } from '@/domain/orders/orders'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Input } from '@/shared/ui/Input'
import { Fault } from '@/shared/ui/Fault'
import { Held } from '@/shared/ui/Held'
import { ActionBar } from '@/shared/ui/Form'
import { RowActions, type RowAction } from '@/shared/ui/RowActions'
import { WorkButton } from '@/shared/ui/WorkButton'
import { blockedBy } from '@/shared/lib/buttonProps'
import { focusPart, focusSoon } from './focusPart'
import type { MoveChoice } from './orderView'
import type { WaitingStatus } from '@/domain/company/workflow'
import type { WaitingOn } from '@/data/workflow'
import { DefectInput, DeliveryInput, ReasonForm, ScoreInput, WAIT_HINT, type Delivery, type ReasonAsk, type Score } from './StepForms'
import { useStepRun, type StepKey } from '@/shared/hooks/useStepRun'
import { META, ROW2 } from './OrderHead'
import type { Returned } from '@/domain/orders/returned'
import { ReturnedLine } from '@/shared/ui/ReturnedLine'
import { WaitingBand, type WaitFacts } from './WaitingBand'

type Action = NextStep['actions'][number]
type Asking = { key: StepKey; code?: string; label: string; verb: string; ask?: ReasonAsk }

interface Props {
  o: EditedOrder
  step: NextStep
  title: (stage: string) => string
  scale: readonly string[]
  defectAt: number
  worker: string | null
  next: { title: string; who: string | null } | null
  choices: MoveChoice[]
  waits: readonly WaitingStatus[]
  wait: WaitFacts | null
  onAssign: () => void
  onReopen: () => void
  onPassed: (key: StepKey) => void
  inline?: boolean
  lead?: ReactNode
  returned?: Returned | null
}

const HOLDS = new Set(['work', 'rate', 'deliver'])
const PASSES = new Set<StepKey>(['finish', 'rate-pass', 'mark-sent'])
const EYEBROW: Partial<Record<NextStep['kind'], string>> = { lead: 'Where it is', view: 'Where it is', sent: 'Closed', cancelled: 'Closed' }

export const isWhereItIs = (kind: NextStep['kind']): boolean => kind in EYEBROW

export function WorkPanel({ o, step, title, scale, defectAt, worker, next, choices, waits, wait, onAssign, onReopen, onPassed, inline, lead, returned }: Props) {
  const { run, busy, waitName } = useStepRun(o, step.stage)
  const [note, setNote] = useState('')
  const [score, setScore] = useState<Score | ''>('')
  const [defect, setDefect] = useState('')
  const [delivery, setDelivery] = useState<Delivery>('email')
  const [asking, setAsking] = useState<Asking | null>(null)
  const [fault, setFault] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const server = !!o.srv
  const timer = server && !!step.stage && HOLDS.has(step.kind)
  const stageRow = o.srv?.stages.find((s) => s.stage === step.stage)
  const shown = step.actions.filter((a) => !(timer && (a.key === 'start' || a.key === 'pause')) && !(a.key === 'move-to' && !choices.length))
  const primary = shown.find((a) => a.primary)
  const rest = shown.filter((a) => a !== primary)
  const passes = step.actions.some((a) => a.key === 'finish' || a.key === 'rate-pass')
  const defective = !!score && Number(score) <= defectAt

  const go = async (key: StepKey, extra: { code?: string; reason?: string; waitingOn?: WaitingOn | null } = {}) => {
    if (key === 'assign') return onAssign()
    if (key === 'reopen') return onReopen()
    if (busy) return
    setHint(null)
    const said = key === 'send-back' ? (extra.reason ?? '') : note
    const refused = await run(key, { note, delivery, ...(score ? { score: Number(score) } : {}), defect: defective ? defect.trim() || said.trim() : '', ...extra })
    setFault(refused)
    if (refused) return
    setAsking(null)
    if (HOLDS.has(step.kind) && PASSES.has(key)) onPassed(key)
    focusSoon('work')
  }

  const pick = async (s: Score) => {
    setScore(s)
    setHint(null)
    if (timer && !score && stageRow?.status === 'assigned' && !stageRow.workingSince) setFault(await run('start'))
  }

  const gapOf = (a: Action): string | null => {
    if (a.why || a.key !== 'rate-pass') return null
    if (!score) return 'Choose a score from 1 to 5 first.'
    return defective && !defect.trim() && !note.trim() ? 'A score this low is a defect: say what was wrong, the field and the page.' : null
  }
  const whyOf = (a: Action): string | null => a.why ?? gapOf(a)

  const warn = (a: Action, why: string) => {
    setHint(why)
    if (a.key === 'rate-pass') requestAnimationFrame(() => document.querySelector<HTMLElement>(score ? '#work-defect' : '#work [role="radio"]')?.focus())
  }

  const ask = (a: Asking) => {
    setFault(null)
    setAsking(a)
  }

  const asksOf = (code: string): ReasonAsk => {
    const s = waits.find((w) => w.code === code)
    return { optional: !!s && !s.needsReason, ...(server && s ? { waitingOn: s.waitingOn } : {}) }
  }

  const menu = (a: Action): RowAction[] =>
    a.key === 'wait'
      ? (a.codes ?? []).map((c) => ({ label: waitName(c), ...(WAIT_HINT[c] ? { hint: WAIT_HINT[c] } : {}), onSelect: () => ask({ key: 'wait', code: c, label: `Why it goes to ${waitName(c)}`, verb: `Move to ${waitName(c)}`, ask: asksOf(c) }) }))
      : choices.map((c) => {
          if (c.group === 'Skip') return { group: c.group, label: `Skip to ${title(c.code)}…`, onSelect: () => ask({ key: 'move-on', label: `Why it skips ${step.stage ? title(step.stage) : 'this stage'}`, verb: `Skip to ${title(c.code)}`, ask: { optional: true } }) }
          const name = c.group === 'Back' ? title(c.code) : c.code === 'canceled' ? 'Cancel the order' : waitName(c.code)
          return c.group === 'Back'
            ? { group: c.group, label: name, onSelect: () => void go('move-to', { code: c.code }) }
            : { group: c.group, label: name, danger: c.code === 'canceled', ...(WAIT_HINT[c.code] ? { hint: WAIT_HINT[c.code] } : {}), onSelect: () => ask({ key: 'move-to', code: c.code, label: c.code === 'canceled' ? 'Why it is cancelled' : `Why it goes to ${name}`, verb: c.code === 'canceled' ? 'Cancel the order' : `Move to ${name}`, ...(c.code === 'canceled' ? {} : { ask: asksOf(c.code) }) }) }
        })

  const button = (a: Action, lead: boolean, size: 'sm' | 'md' | 'lg' = 'md') => {
    if (a.key === 'wait' || a.key === 'move-to')
      return <RowActions key={a.key + a.label} name={o.id} trigger={<Btn variant="outline" size={size}>{a.label}</Btn>} actions={menu(a)} />
    const gap = gapOf(a)
    const onClick = () => (gap ? warn(a, gap) : a.key === 'send-back' ? ask({ key: 'send-back', label: 'What needs fixing?', verb: a.label }) : void go(a.key))
    const gate = a.why ? blockedBy(a.why) : gap && hint ? { 'aria-describedby': 'work-hint' } : {}
    return (
      <Btn key={a.key + a.label} size={size} variant={lead ? 'primary' : 'outline'} busy={busy} data-primary={lead ? '' : undefined} {...gate} onClick={onClick}>
        {a.label}
      </Btn>
    )
  }

  const scoring = step.actions.some((a) => a.key === 'rate-pass' && !a.why)
  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      {primary ? <span className="contents max-[639px]:hidden">{button(primary, true)}</span> : null}
      {rest.map((a) => button(a, false))}
    </div>
  )
  const band = step.kind === 'waiting' && wait
  const heading = step.kind === 'view' ? 'View only' : step.kind === 'waiting' ? 'Waiting' : step.title.replace(/^Your stage: /, '')
  const holder = step.kind === 'lead' ? step.title.replace(/^.*? · /, '') : step.kind === 'view' ? heading : ''
  const eyebrow = step.kind === 'rate' && step.stage ? `Your stage · ${title(step.stage)}` : HOLDS.has(step.kind) ? 'Your stage' : EYEBROW[step.kind]

  const told = hint ? (
    <p id="work-hint" className="tf-error m-0" role="alert">
      {hint}
    </p>
  ) : null
  const fills = asking?.key === 'send-back' && defective && !defect.trim() ? `This reason is also kept as what was wrong for the score of ${score}.` : null
  const asked = asking ? <ReasonForm key={asking.verb} label={asking.label} verb={asking.verb} busy={busy} also={fills} {...(asking.ask ? { ask: asking.ask } : {})} onCancel={() => {
    setAsking(null)
    focusSoon('work')
  }} onSend={(reason, waitingOn) => void go(asking.key, { reason, waitingOn, ...(asking.code ? { code: asking.code } : {}) })} /> : null
  const dock = primary ? (
    <Dock>
      <span className="min-w-0 text-13">{whyOf(primary) ?? heading}</span>
      {whyOf(primary) ? (
        <Btn variant="outline" onClick={() => focusPart('work', true)}>
          Go to it
        </Btn>
      ) : (
        button(primary, true, 'lg')
      )}
    </Dock>
  ) : null

  if (inline)
    return (
      <div id="work" role="group" aria-label={EYEBROW[step.kind] ?? 'Where it is'} className="grid gap-2">
        <div className={ROW2}>
          <p className={`m-0 ${META}`}>
            {lead}
            <span>
              {holder ? <b className="font-semibold text-foreground">{holder}</b> : null}
              {holder && step.line ? ' · ' : ''}
              {step.line.replace(/^View only\. /, '')}
            </span>
          </p>
          {shown.length ? actions : null}
        </div>
        {told}
        {asked}
        <Fault text={fault} />
        {dock}
      </div>
    )

  if (band)
    return (
      <div id="work" className="grid gap-2">
        <WaitingBand title={step.title} line={step.line} facts={wait}>
          {shown.length ? actions : null}
        </WaitingBand>
        {told}
        {asked}
        <Fault text={fault} />
        {dock}
      </div>
    )

  return (
    <Card id="work">
      <CardHead eyebrow={eyebrow} title={heading} />
      <CardBody>
        <div className="grid gap-3">
          {timer && step.stage ? <WorkButton order={o} stage={step.stage} size="lg" display="timer" /> : null}
          {returned ? <ReturnedLine {...returned} /> : null}
          {step.line ? <p className="m-0 text-sm">{step.line.replace(/^View only\. /, '')}</p> : null}
          {step.actions.some((a) => a.key === 'mark-sent' && a.primary) ? <DeliveryInput value={delivery} onChange={setDelivery} /> : null}
          <div className="flex flex-wrap items-center gap-3 max-[639px]:[&_button]:min-h-11">
            {scoring ? <ScoreInput scale={scale} defectAt={defectAt} score={score} worker={worker ?? 'the stage'} onScore={(s) => void pick(s)} /> : null}
            <div className="flex min-w-0 flex-auto flex-wrap items-center gap-2">
              {passes && next ? (
                <div className="min-w-56 flex-1 max-[639px]:basis-full">
                  <Input
                    label={`Note for ${next.who ? `${next.who} at ` : ''}${next.title}, optional`}
                    placeholder={`Note for ${next.who ? `${next.who} at ` : ''}${next.title} (optional)`}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              ) : null}
              {shown.length ? actions : null}
            </div>
          </div>
          {scoring && score && Number(score) <= defectAt ? (
            <DefectInput
              value={defect}
              fill={defect.trim() ? null : note.trim() || null}
              onChange={(t) => {
                setDefect(t)
                setHint(null)
              }}
            />
          ) : null}
          {told}
          {asked}
          <Fault text={fault} />
        </div>
      </CardBody>
      {dock}
    </Card>
  )
}

function Dock({ children }: { children: ReactNode }) {
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.tf-savebar--dock')
    if (!bar) return
    const root = document.documentElement
    const seen = new ResizeObserver(() => root.style.setProperty('--dock-h', `${bar.offsetHeight}px`))
    seen.observe(bar)
    return () => {
      seen.disconnect()
      root.style.removeProperty('--dock-h')
    }
  }, [])
  return createPortal(<ActionBar className="tf-savebar--dock min-[640px]:hidden">{children}</ActionBar>, document.body)
}

export function PassedPanel({ line, next, onNext, onBack }: { line: string; next: string | null; onNext: () => void; onBack: () => void }) {
  const lead = (
    <Held fresh>
      {next ? (
        <Btn data-primary="" onClick={onNext}>
          Open next: {next}
        </Btn>
      ) : (
        <Btn data-primary="" onClick={onBack}>
          Back to my work
        </Btn>
      )}
    </Held>
  )
  return (
    <Card id="work">
      <CardHead eyebrow="Your stage" title="Passed on" />
      <CardBody>
        <div className="grid gap-4">
          <p className="m-0 text-sm" role="status">
            {line}
          </p>
          <div className="flex flex-wrap gap-2">
            <span className="max-[639px]:hidden">{lead}</span>
            {next ? (
              <Btn variant="outline" onClick={onBack}>
                Back to my work
              </Btn>
            ) : null}
          </div>
        </div>
      </CardBody>
      <Dock>
        <span className="min-w-0 text-13">Passed on</span>
        {lead}
      </Dock>
    </Card>
  )
}
