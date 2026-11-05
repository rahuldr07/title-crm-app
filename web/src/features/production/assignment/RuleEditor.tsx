import { useState } from 'react'
import { useStageName } from '@/domain/company/naming'
import { useStore, type Store } from '@/shared/lib/store'
import type { Candidate } from '@/domain/assignment/narrow'
import { ASSIGN_STAGES } from '@/data/org'
import { PRODUCTS } from '@/data/catalog'
import { EVERYSTATE, stateName } from '@/domain/assignment/qualification'
import { ruleThen, ruleWhen, type RuleDraft } from '@/domain/assignment/ruleText'
import type { Person } from '@/data/types'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { Pill } from '@/shared/ui/Button'
import { Inline, Note } from '@/shared/ui/Layout'
import { draftHits, withCond } from './ruleDraft'
import { Banner } from '@/shared/ui/Banner'

export function RuleEditor({
  store,
  locked,
  orders,
  problem,
  everyone,
}: {
  store: Store<RuleDraft>
  locked: boolean | undefined
  orders: Candidate[]
  problem: string | null
  everyone: Person[]
}) {
  const stageName = useStageName()
  const draft = useStore(store)
  const setDraft = store.update
  const hits = draftHits(orders, draft.cond)
  const noCond = !Object.keys(draft.cond).length
  const noPool = draft.k !== 'block' && !draft.pool.length
  const [find, setFind] = useState('')
  const q = find.trim().toLowerCase()
  const pool = everyone.filter((x) => x.dep.length && x.active !== false && (!q || x.n.toLowerCase().includes(q)))
  const groups = [...new Set(pool.map((p) => p.dep[0] ?? ''))].map((dep): [string, Person[]] => [dep, pool.filter((p) => (p.dep[0] ?? '') === dep)])
  const setCond = (k: 'stage' | 'product' | 'state', v: string) => setDraft((d) => withCond(d, k, v))

  return (
    <>
      <Fields>
        <Field label="Name" wide>
          <Input
            field
            id="ru-n"
            value={draft.n}
            placeholder="e.g. Alaska searches to the courthouse pair"
            onChange={(e) => setDraft((d) => ({ ...d, n: e.target.value }))}
          />
        </Field>
        <Field label="What it does">
          <Select
            field
            id="ru-k"
            disabled={locked}
            value={draft.k}
            onChange={(v) => setDraft((d) => ({ ...d, k: v }))}
            options={[
              ['route', 'Routes — only these people may take it'],
              ['block', 'Blocks — nobody may take it'],
              ['prefer', 'Prefers — pick these first'],
            ]}
          />
        </Field>
        <Field label="Active">
          <Select
            field
            id="ru-o"
            disabled={locked}
            value={draft.on ? 'on' : 'off'}
            onChange={(v) => setDraft((d) => ({ ...d, on: v !== 'off' }))}
            options={[
              ['on', 'On'],
              ['off', 'Off'],
            ]}
          />
        </Field>
      </Fields>

      <div className="mt-4.5 text-sm font-semibold">When an order matches all of these</div>
      <Note margin="0 0 10px">
        Leave one as <b>any</b> to ignore it. This is the condition the engine runs — not a
        description of one.
      </Note>
      <Fields>
        <Field label="Stage">
          <Select
            field
            id="ru-st"
            value={draft.cond.stage ?? ''}
            onChange={(v) => setCond('stage', v)}
            options={[['', 'any stage'], ...ASSIGN_STAGES.map((x) => [x, stageName(x)] as const)]}
          />
        </Field>
        <Field label="Product">
          <Select
            field
            id="ru-pr"
            value={draft.cond.product ?? ''}
            onChange={(v) => setCond('product', v)}
            options={[['', 'any product'], ...PRODUCTS.map((x) => [x.id, x.id] as const)]}
          />
        </Field>
        <Field label="State">
          <Select
            field
            id="ru-sta"
            value={draft.cond.state ?? ''}
            onChange={(v) => setCond('state', v)}
            options={[['', 'any state'], ...EVERYSTATE().map((x) => [x, `${x} — ${stateName(x)}`] as const)]}
          />
        </Field>
      </Fields>

      {draft.k !== 'block' ? (
        <div className="mt-4.5">
          <div className="text-sm font-semibold">Who it routes to</div>
          <Note margin="0 0 10px">
            Tick the people this rule allows. Narrowing it to nobody is how an order ends up with
            nowhere to go.
          </Note>
          <Input label="Find a person" placeholder="Type a name to narrow the list" value={find} onChange={(e) => setFind(e.target.value)} />
          {groups.map(([dep, people]) => (
            <div key={dep} className="mt-3">
              <div className="text-13 font-semibold">{stageName(dep)}</div>
              <Inline wrap gap={6} align={false}>
                {people.map((p) => {
                  const picked = draft.pool.includes(p.id)
                  return (
                    <Pill
                      key={p.id}
                      on={picked}
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          pool: picked ? d.pool.filter((x) => x !== p.id) : [...d.pool, p.id],
                        }))
                      }
                    >
                      {p.n}
                    </Pill>
                  )
                })}
              </Inline>
            </div>
          ))}
          {groups.length ? null : <Note top={8}>Nobody’s name has “{find.trim()}” in it.</Note>}
        </div>
      ) : null}

      <Banner
        tone={noPool ? 'danger' : noCond ? 'warning' : 'info'}
        className="mt-4.5"
        title={`When ${ruleWhen({ cond: draft.cond })}`}
      >
        <span className="block">{ruleThen({ k: draft.k, pool: draft.pool })}.</span>
        {noCond ? <b>No condition set, so this matches every order. </b> : null}
        Matches <b>{hits.toLocaleString()}</b> of today’s {orders.length.toLocaleString()} orders.{' '}
        {noPool ? <b>Nobody is ticked, so every match would become an exception.</b> : null}
      </Banner>

      {problem ? (
        <Banner tone="warning" className="mt-3.5 mb-0 mx-0">{problem}</Banner>
      ) : null}

      {locked ? (
        <Banner tone="warning" className="mt-3.5 mb-0 mx-0" title="This rule cannot be switched off or retyped">
          {draft.k === 'prefer'
            ? 'Something has to decide between two equally eligible people.'
            : 'Assigning outside a department, or letting somebody check their own work, are the two things this system must never do.'}
        </Banner>
      ) : null}

      {draft.k !== 'route' && !locked ? (
        <Banner tone="warning" className="mt-3.5 mb-0 mx-0" title="Saved, but not applied yet">
          This board only applies Routes rules. A {draft.k === 'block' ? 'Blocks' : 'Prefers'} rule is kept and listed, and a dry run
          includes it, but it does not change who is picked.
        </Banner>
      ) : null}

      <Banner tone="info" className="mt-3.5 mb-0 mx-0" title="A change re-places today’s work">
        Saving a rule recomputes today’s board, so work already placed can move. A dry run shows what it would do first.
      </Banner>
    </>
  )
}
