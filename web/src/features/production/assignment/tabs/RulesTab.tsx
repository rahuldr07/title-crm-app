import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createStore } from '@/shared/lib/store'
import { Btn } from '@/shared/ui/Button'
import { RowActions } from '@/shared/ui/RowActions'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useRules } from '@/domain/assignment/RulesProvider'
import { placementOf } from '@/domain/orders/orders'
import type { AssignmentBoard } from '@/domain/assignment/engine'
import { moveProblem } from '@/domain/assignment/rules'
import { Switch } from '@/shared/ui/Controls'
import { RULE_KIND, heldOnly, removeProblem, ruleEffectParts, ruleProblem, ruleThen, ruleWhen, toggleProblem, type RuleDraft } from '@/domain/assignment/ruleText'
import type { Rule } from '@/data/types'
import { ENGINEOPTS } from '@/data/org'
import { useStaff } from '@/domain/people/roster'
import { DryRunResult } from '@/features/production/assignment/DryRunResult'
import { EngineSettings } from '@/features/production/assignment/EngineSettings'
import { RuleEditor } from '@/features/production/assignment/RuleEditor'
import { RuleHistory } from '@/features/production/assignment/RuleHistory'
import { blankRule, draftOf } from '@/features/production/assignment/ruleDraft'
import { Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'

export function RulesTab({ board, onTab }: { board: AssignmentBoard; onTab: (t: 'Levels') => void }) {
  const everyone = useStaff()
  const { modal, openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const ask = useConfirm()
  const { rules, engine, setEngine, toggle, save, remove, move, dryRun } = useRules()
  const { run } = board

  const [editing, setEditing] = useState<{ id: string | null } | null>(null)
  const [draft] = useState(() => createStore<RuleDraft>(blankRule()))
  const [problem, setProblem] = useState<string | null>(null)
  const [reshow, setReshow] = useState(0)

  const on = rules.filter((r) => r.on).length

  const showDryRun = useCallback(
    (d?: RuleDraft) => {
      const r = dryRun(d)
      const { placed: live, open: liveExc } = placementOf(run)
      openModal({
        title: d?.n ? `Dry run — ${d.n}, not saved` : 'Dry run — nothing was changed',
        body: <DryRunResult r={r} live={live} liveExc={liveExc} today={run.today.length} />,
        footer: d ? (
          <>
            <Btn variant="outline" onClick={() => setReshow((n) => n + 1)}>
              Back to the rule
            </Btn>
            <Btn
              onClick={() => {
                setEditing(null)
                closeModal()
              }}
            >
              Close
            </Btn>
          </>
        ) : (
          <Btn onClick={closeModal}>Close</Btn>
        ),
      })
    },
    [dryRun, openModal, closeModal, run],
  )

  const ruleHistory = () =>
    openModal({
      title: 'Rule change history',
      body: <RuleHistory rules={rules} fired={run.fired} />,
      footer: <Btn onClick={closeModal}>Close</Btn>,
    })

  const startEdit = (r?: Rule) => {
    setProblem(null)
    draft.set(r ? draftOf(r) : blankRule())
    setEditing({ id: r?.id ?? null })
  }

  const stopEdit = useCallback(() => {
    setEditing(null)
    closeModal()
  }, [closeModal])

  const commit = useCallback(() => {
    const held = draft.get()
    const bad = ruleProblem(held, rules, editing?.id ?? null)
    if (bad) return setProblem(bad)
    const refused = save(held, editing?.id ?? null)
    if (refused) return setProblem(refused)
    toast({ title: editing?.id ? 'Rule saved' : 'Rule added', rec: held.n.trim() })
    stopEdit()
  }, [draft, rules, editing, save, toast, stopEdit])

  const actions = useRef({ commit, stopEdit, showDryRun })
  useEffect(() => {
    actions.current = { commit, stopEdit, showDryRun }
  })

  useEffect(() => {
    if (!editing) return
    const locked = editing.id ? rules.find((r) => r.id === editing.id)?.lock : false

    openModal({
      title: editing.id ? `Edit rule — ${rules.find((r) => r.id === editing.id)?.n ?? ''}` : 'New rule',
      body: (
        <RuleEditor store={draft} locked={locked} orders={run.orders} problem={problem} everyone={everyone} />
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={() => actions.current.stopEdit()}>
            Cancel
          </Btn>
          <Btn variant="outline" onClick={() => actions.current.showDryRun(draft.get())}>
            Dry run
          </Btn>
          <Btn onClick={() => actions.current.commit()}>
            {editing.id ? 'Save rule' : 'Create rule'}
          </Btn>
        </>
      ),
    })
  }, [editing, draft, problem, rules, run, openModal, reshow, everyone])

  const [seen, setSeen] = useState(modal)
  if (seen !== modal) {
    setSeen(modal)
    if (seen !== null && modal === null && editing) setEditing(null)
  }

  return (
    <>
      <Fault text={fault} />
      <Banner
        tone="info"
        title="Applied in order, top to bottom — each one narrows what is left"
      >
        {Object.entries(RULE_KIND).map(([k, v], i) => (
          <span key={k}>
            {i ? ' · ' : ''}
            <Chip kind={v[1]}>{v[0]}</Chip> {v[2]}
          </span>
        ))}
      </Banner>

      <Card top={16}>
        <CardHead
          title="Rules"
          actions={
            <>
              <span className="tf-muted text-13">
                {on} of {rules.length} on
              </span>
              <Btn size="sm" variant="outline" onClick={() => startEdit()}>
                ＋ Add rule
              </Btn>
            </>
          }
        />
        <List bare>
          {rules.map((r, i) => {
            const kind = RULE_KIND[r.k] ?? RULE_KIND.prefer
            const [before, em, after] = ruleEffectParts(r, run.fired[r.id] ?? 0, run.narrowed[r.id])
            return (
              <ListItem
                key={r.id}
                icon={<span className="font-mono tabular-nums">{i + 1}</span>}
                title={
                  <>
                    {r.n} <Chip kind={kind[1]}>{kind[0]}</Chip>
                    {r.lock ? (
                      <>
                        {' '}
                        <Chip>Locked</Chip>
                      </>
                    ) : null}
                    {heldOnly(r) ? (
                      <>
                        {' '}
                        <Chip kind="r">Saved, not applied yet</Chip>
                      </>
                    ) : null}
                  </>
                }
                detail={
                  <>
                    <span className="block">
                      When <span className="font-semibold">{ruleWhen(r)}</span> → {ruleThen(r)}
                    </span>
                    <span className="block">
                      {before}
                      {em ? <span className="font-semibold">{em}</span> : null}
                      {after}
                    </span>
                  </>
                }
                right={
                  <span className="inline-flex items-center gap-3">
                  {toggleProblem(r) ? null : (
                    <Switch label={`${r.n} ${r.on ? 'on' : 'off'}`} checked={r.on} onChange={() => refuse(toggle(r.id))} />
                  )}
                  <RowActions
                    name={r.n}
                    actions={[
                      r.k === 'cover'
                        ? { label: 'Edit levels', onSelect: () => onTab('Levels') }
                        : { label: 'Edit', onSelect: () => startEdit(r) },
                      { label: 'Move up', refused: moveProblem(rules, r.id, -1), onSelect: () => refuse(move(r.id, -1)) },
                      { label: 'Move down', refused: moveProblem(rules, r.id, 1), onSelect: () => refuse(move(r.id, 1)) },
                      {
                        label: 'Remove',
                        danger: true,
                        refused: removeProblem(r),
                        onSelect: () =>
                          ask({
                            intent: 'loss',
                            title: `Remove ${r.n}?`,
                            body: 'New orders stop being placed by this rule. Stages already placed stay where they are.',
                            confirm: 'Remove the rule',
                            cancel: 'Keep the rule',
                            onConfirm: () => {
                              const refused = remove(r.id)
                              if (refused) throw new Refusal(refused)
                              toast({ title: 'Rule removed', rec: r.n })
                            },
                          }),
                      },
                    ]}
                  />
                  </span>
                }
              />
            )
          })}
        </List>
        <CardBody>
          <Note margin={0}>
            <b>Department membership</b> and <b>self-review</b> cannot be switched off — doing so would let the system
            do something it should never do. <b>Fill the emptiest first</b> is locked for a different reason: there has
            to be some way to choose between two equally eligible people.
          </Note>
        </CardBody>
      </Card>

      <div className="mt-4 grid items-start gap-4 min-[900px]:grid-cols-2">
        <EngineSettings engine={engine} onPick={(k, v) => {
            if (refuse(setEngine(k, v))) toast({ title: 'Engine setting saved', rec: 'Engine', text: ENGINEOPTS[k].find((o) => o[0] === v)?.[1] ?? String(v) })
          }} />

        <Card padded>
          <Label>Test a change before it goes live</Label>
          <Note>
            Run the current rules against today’s {run.today.length} orders and see what would move.
          </Note>
          <Btn className="w-full mt-3" onClick={() => showDryRun()}>
            Dry run against today
          </Btn>
          <Btn variant="outline" className="w-full mt-2" onClick={ruleHistory}>
            Rule change history
          </Btn>
          <Note top={12}>
            A dry run never touches anyone’s queue. It reports what the rules <i>would</i> have done.
          </Note>
        </Card>
      </div>
    </>
  )
}
