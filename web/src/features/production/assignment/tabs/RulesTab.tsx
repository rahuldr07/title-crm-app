import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createStore } from '@/shared/lib/store'
import { Btn } from '@/shared/ui/Button'
import { RowActions } from '@/shared/ui/RowActions'
import { Card } from '@/shared/ui/Card'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useRules } from '@/domain/assignment/RulesProvider'
import { placementOf } from '@/domain/orders/orders'
import type { AssignmentBoard } from '@/domain/assignment/engine'
import { Switch } from '@/shared/ui/Controls'
import { Tip } from '@/shared/ui/Tip'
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

export function RulesTab({ board, onTab }: { board: AssignmentBoard; onTab: (t: 'Levels') => void }) {
  const everyone = useStaff()
  const { modal, openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const ask = useConfirm()
  const { rules, engine, setEngine, toggle, save, remove, dryRun } = useRules()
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
      <Note margin={0}>Checked top to bottom, in this order. Each rule takes people off the list; point at a rule’s tag to see what it does.</Note>

      <SettingsSection
        title="Rules"
        sub={`${on} of ${rules.length} on. Locked: the department and own-work rules guard against wrong work; Most room goes first picks between the people left.`}
        actions={
          <Btn size="sm" variant="outline" onClick={() => startEdit()}>
            ＋ Add rule
          </Btn>
        }
      >
        <Card>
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
                      {r.n}{' '}
                      <Tip text={`${kind[0]}: ${kind[2]}`}>
                        <span className="inline-flex">
                          <Chip kind={kind[1]}>{kind[0]}</Chip>
                        </span>
                      </Tip>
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
                          ? { label: 'Edit product lists', onSelect: () => onTab('Levels') }
                          : { label: 'Edit', onSelect: () => startEdit(r) },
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
        </Card>
      </SettingsSection>

      <EngineSettings
        engine={engine}
        onPick={(k, v) => {
          if (refuse(setEngine(k, v))) toast({ title: 'Engine setting saved', rec: 'Engine', text: ENGINEOPTS[k].find((o) => o[0] === v)?.[1] ?? String(v) })
        }}
      />

      <SettingsSection title="Test a change before it goes live" sub={`Run today’s ${run.today.length} orders through the current rules. Nobody’s queue changes.`}>
        <span className="flex flex-wrap gap-2">
          <Btn variant="outline" onClick={() => showDryRun()}>
            Dry run against today
          </Btn>
          <Btn variant="outline" onClick={ruleHistory}>
            Rule change history
          </Btn>
        </span>
      </SettingsSection>
    </>
  )
}
