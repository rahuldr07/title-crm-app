import { Fragment, useEffect, useRef, useState } from 'react'
import { STAGE_CODES, type StageCode, type WaitWho } from '@/data/workflow'
import { PAIRS } from '@/data/org'
import type { Workflow } from '@/domain/company/workflow'
import { setAccess, setWait, type Access, type Draft } from '@/domain/company/workflowDraft'
import { useDepartments } from '@/domain/company/departments'
import { useStageName, type NamingRow } from '@/domain/company/naming'
import { stageLabel } from '@/domain/orders/stageLabel'
import { useBudget } from '@/domain/assignment/turnaround'
import { timeAllowed, stageWindows } from '@/domain/assignment/sla'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { Card } from '@/shared/ui/Card'
import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { Field, Fields } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { Seg } from '@/shared/ui/Seg'
import { CellButton } from '@/shared/ui/MatrixTable'
import { Note } from '@/shared/ui/Layout'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { Peek } from '@/shared/ui/Peek'
import type { Change } from '@/features/configure/company/workflowChanges'

const ACCESS: readonly (readonly [Access | 'none', string])[] = [
  ['works', 'Works it'],
  ['sees', 'Only sees it'],
  ['none', 'No'],
]

const WHO: readonly (readonly [WaitWho | 'leads', string])[] = [
  ['holder', 'Holder'],
  ['department', 'Department'],
  ['leads', 'Leads only'],
]

const ACCESS_TEXT: Record<string, string> = { works: 'Works it', sees: 'Only sees it', none: 'No' }
const WHO_TEXT: Record<string, string> = { holder: 'The holder', department: 'Its department', leads: 'Leads only' }

export function WorkflowMap({
  wf,
  draft,
  lock,
  change,
  changes,
  naming,
  names,
  rename,
  sent,
}: {
  wf: Workflow
  draft: Draft | null
  lock: string | null
  change: (f: (d: Draft) => Draft) => void
  changes: readonly Change[]
  naming: readonly NamingRow[]
  names: { value: Record<string, string>; set: (concept: string, name: string) => void }
  rename: ((stage: string) => void) | null
  sent: string
}) {
  const stageName = useStageName()
  const depts = useDepartments()
  const budget = useBudget()
  const go = useGo()
  const [open, setOpen] = useState<StageCode | null>(null)
  const phone = useMediaQuery('(max-width: 639px)')
  const opener = useRef<HTMLButtonElement | null>(null)
  const close = () => {
    setOpen(null)
    if (!phone) requestAnimationFrame(() => opener.current?.focus())
  }
  const shown = draft ?? wf
  const title = (s: StageCode) => stageName(stageLabel(s))
  const windows = stageWindows(24, budget.buffer, budget.base)
  const hoursOf = (s: StageCode) => windows.find((w) => w.stage === stageLabel(s))
  const workers = (s: StageCode) => shown.access.filter((a) => a.stage === s && a.access === 'works').map((a) => stageName(depts.find((d) => d.id === a.department)?.n ?? a.department))
  const waits = (s: StageCode) => shown.statuses.filter((w) => !w.retired && shown.waits[s]?.[w.code])
  const checks = (s: StageCode) => {
    const of = PAIRS[stageLabel(s)]
    return of ? stageName(of) : null
  }
  const docReq = wf.statuses.find((w) => w.code === 'doc_req')

  const editor = open ? (
    <StageEditor
      key={open}
      stage={open}
      sheet={phone}
      shown={shown}
      lock={lock}
      change={change}
      changes={changes.filter((c) => c.stage === open).length}
      title={title(open)}
      checks={checks(open)}
      hours={hoursOf(open)}
      buffer={budget.buffer}
      row={naming.find((r) => r.stage === stageLabel(open))}
      names={names}
      rename={rename}
      onClose={close}
      onBudget={() => go({ to: '/settings/$section', params: { section: 'turnaround' } })}
    />
  ) : null

  return (
    <SettingsSection
      title="How the workflow works"
      sub={`Every order moves left to right through ${STAGE_CODES.length} stages, and each stage is worked by a department. A check stage (QC) looks at the stage before it, scores it from 1 to 5, and passes the order on or sends it back. Each stage gets a share of the client’s deadline. An order can wait at a stage, for a document or an answer, and returns to that same stage when the wait is lifted.`}
    >
      <Card padded>
        <div className="tf-flow">
          <ol className="tf-flow__row" aria-label="The order’s journey">
            {STAGE_CODES.map((s, i) => {
              const of = checks(s)
              const h = hoursOf(s)
              const w = waits(s)
              const who = workers(s)
              return (
                <Fragment key={s}>
                  {i ? (
                    <li className="tf-flow__arrow" aria-hidden>
                      →
                    </li>
                  ) : null}
                  <li className="tf-flow__step">
                    <CellButton
                      className="tf-flow__stage"
                      label={`${title(s)}: ${who.length ? `worked by ${who.join(', ')}` : 'no department works it'}${of ? `, checks ${of}` : ''}${h ? `, ${timeAllowed(h.hours)} allowed` : ''}`}
                      aria-expanded={open === s}
                      aria-controls="wf-stage"
                      onClick={(e) => {
                        opener.current = e.currentTarget
                        setOpen(open === s ? null : s)
                      }}
                    >
                      <b>{title(s)}</b>
                      <span>{who.length ? `Worked by ${who.join(', ')}` : 'No department works it'}</span>
                      {of ? <span className="tf-flow__tag">Checks {of}</span> : null}
                      <span>{h ? `${timeAllowed(h.hours)} allowed · ${h.pct}%` : 'No time set'}</span>
                    </CellButton>
                    {w.length ? (
                      <div className="tf-flow__wait">
                        <span>Can wait</span>
                        {w.map((x) => (
                          <span key={x.code}>⏸ {x.name}</span>
                        ))}
                        <span>↩ back to {title(s)}</span>
                      </div>
                    ) : null}
                  </li>
                </Fragment>
              )
            })}
            <li className="tf-flow__arrow" aria-hidden>
              →
            </li>
            <li className="tf-flow__end">{sent}</li>
          </ol>
        </div>
        {editor}
        <Note top={12} bottom={0}>
          Hours are for a 24-hour order after the {budget.buffer}% safety buffer. Click a stage to see and change it. A lead may use any wait at any stage.
        </Note>
      </Card>
      <Note margin={0}>
        <b>Example.</b> An order arrives → {title('search')} finds the records → {title('search_qc')} checks the search and scores it → {title('typing')} types the report → {title('typing_qc')} checks the typing and scores it → {title('rts')} sends it to the client, and it is {sent}. If {title('search')} needs a document from the client, it puts the order on {docReq?.name ?? 'Doc Req'}
        {docReq?.pausesClock ? ', the clock stops' : ''}, and the order comes back to {title('search')} when the document arrives.
      </Note>
    </SettingsSection>
  )
}

function StageEditor({
  stage,
  sheet,
  shown,
  lock,
  change,
  changes,
  title,
  checks,
  hours,
  buffer,
  row,
  names,
  rename,
  onClose,
  onBudget,
}: {
  stage: StageCode
  sheet: boolean
  shown: Pick<Workflow, 'statuses' | 'waits' | 'access'>
  lock: string | null
  change: (f: (d: Draft) => Draft) => void
  changes: number
  title: string
  checks: string | null
  hours: { hours: number; pct: number } | undefined
  buffer: number
  row: NamingRow | undefined
  names: { value: Record<string, string>; set: (concept: string, name: string) => void }
  rename: ((stage: string) => void) | null
  onClose: () => void
  onBudget: () => void
}) {
  const stageName = useStageName()
  const reference = useVariant() === 'reference'
  const depts = useDepartments()
  const box = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!sheet) head.current?.scrollIntoView({ block: 'start' })
      box.current?.querySelector<HTMLElement>('input:not([disabled]), [role="radio"][aria-checked="true"], button:not([disabled])')?.focus({ preventScroll: !sheet })
    })
    return () => cancelAnimationFrame(id)
  }, [sheet])
  const accessOf = (d: string) => shown.access.find((a) => a.stage === stage && a.department === d)?.access ?? 'none'
  const worked = shown.access.some((a) => a.stage === stage && a.access === 'works')
  const active = shown.statuses.filter((s) => !s.retired)
  const fields = (
    <div id="wf-stage" ref={box}>
      {lock ? <Banner tone="info" top={12}>{lock}</Banner> : null}
      <Fields style={{ marginTop: 'var(--space-4)' }}>
        {row ? (
          <Field label="Name shown to staff" hint="Every screen, report and export prints this name." wide>
            {rename ? (
              <span className="flex flex-wrap items-center gap-3">
                <b>{row.name}</b>
                <Btn size="sm" variant="outline" onClick={() => rename(row.status ?? '')}>
                  Rename
                </Btn>
              </span>
            ) : (
              <Input field style={{ maxWidth: 260 }} value={names.value[row.concept] ?? ''} onChange={(e) => names.set(row.concept, e.target.value)} />
            )}
          </Field>
        ) : null}
        <Field label="Who works this stage" as="text" hint="Works it: its people can be given this stage. Only sees it: they see the orders here and follow who works them on Team, but are not given them." wide>
          <div className="grid gap-2">
            {depts.map((d) => {
              const name = stageName(d.n)
              const v = accessOf(d.id)
              return (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{name}</span>
                  {lock ? (
                    <span>{ACCESS_TEXT[v]}</span>
                  ) : (
                    <Seg label={`${name} on ${title}`} value={v} options={ACCESS} onChange={(x) => change((dr) => setAccess(dr, d.id, stage, x === 'none' ? null : x))} />
                  )}
                </div>
              )
            })}
          </div>
        </Field>
        {worked ? null : <Banner tone="warning">Nobody can be given {title} until a department works it. Saving is refused until one does.</Banner>}
        <Field label="Is this a check of the previous stage?" as="text" hint="Fixed for now: which stage checks which cannot be changed here yet." wide>
          <span>{checks ? `Yes. ${title} checks ${checks}: it scores ${checks} from 1 to 5, then passes the order on or sends it back to ${checks} with a reason.` : `No. ${title} does its own work; nobody here scores the stage before.`}</span>
        </Field>
        <Field label="Time allowed" as="text" hint="A share of the client’s deadline. It is set for every stage together, so the shares add up to 100%." wide>
          <span className="flex flex-wrap items-center gap-3">
            <span>{hours ? `${hours.pct}% of the deadline, ${timeAllowed(hours.hours)} on a 24-hour order (after the ${buffer}% buffer).` : 'Not set.'}</span>
            <Btn size="sm" variant="outline" onClick={onBudget}>
              {reference ? 'Change in Delivery time targets' : 'Change in SLA and turnaround'}
            </Btn>
          </span>
        </Field>
        <Field label="Where an order can wait here" as="text" hint={`Who may put an order on each wait while it is at ${title}. The order comes back to ${title} when the wait is lifted. Leads may always use any wait.`} wide>
          <div className="grid gap-2">
            {active.map((s) => {
              const v = shown.waits[stage]?.[s.code] ?? 'leads'
              return (
                <div key={s.code} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{s.name}</span>
                  {lock ? (
                    <span>{WHO_TEXT[v]}</span>
                  ) : (
                    <Seg label={`Who may set ${s.name} on ${title}`} value={v} options={WHO} onChange={(x) => change((dr) => setWait(dr, s.code, stage, x === 'leads' ? null : x))} />
                  )}
                </div>
              )
            })}
          </div>
        </Field>
      </Fields>
      {changes ? (
        <p className="m-0 mt-4 text-sm" aria-live="polite">
          {changes === 1 ? 'One change here is' : `${changes} changes here are`} waiting to be saved; Before you save, at the end of the page, says what each one does.
        </p>
      ) : null}
    </div>
  )
  if (sheet)
    return (
      <Peek title={title} eyebrow="Stage" sub="What happens at this stage, and who may do it." open onOpenChange={(o) => (o ? null : onClose())}>
        {fields}
      </Peek>
    )
  return (
    <section
      ref={head}
      aria-label={`${title} stage`}
      className="mt-4"
      style={{ scrollMarginTop: 'calc(var(--topbar-height) + var(--space-4))' }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onClose()
      }}
    >
      <Card outline padded>
        <div className="tf-set__head">
          <div>
            <h4 className="tf-heading">{title}</h4>
            <p>What happens at this stage, and who may do it.</p>
          </div>
          <Btn size="sm" variant="outline" onClick={onClose}>
            Close
          </Btn>
        </div>
        {fields}
      </Card>
    </section>
  )
}
