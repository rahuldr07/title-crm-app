import { useState } from 'react'
import { useStageName } from '@/domain/company/naming'
import { useStore, type Store } from '@/shared/lib/store'
import type { Candidate } from '@/domain/assignment/narrow'
import { ASSIGN_STAGES } from '@/data/org'
import { PRODUCTS } from '@/data/catalog'
import { useClients } from '@/domain/company/clients'
import { ruleThen, ruleWhen, type RuleDraft } from '@/domain/assignment/ruleText'
import type { Person } from '@/data/types'
import { Field, Fields } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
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
  const noPool = !draft.pool.length
  const clients = useClients()
  const [find, setFind] = useState('')
  const q = find.trim().toLowerCase()
  const pool = everyone.filter((x) => x.dep.length && x.active !== false && (!q || x.n.toLowerCase().includes(q)))
  const groups = [...new Set(pool.map((p) => p.dep[0] ?? ''))].map((dep): [string, Person[]] => [dep, pool.filter((p) => (p.dep[0] ?? '') === dep)])
  const setCond = (k: 'stage' | 'product' | 'client', v: string) => setDraft((d) => withCond(d, k, v))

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
              ['route', 'Only these people may take it'],
              ['block', 'These people never take it'],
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
        Leave one as <b>any</b> to ignore it.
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
        <Field label="Client">
          <Select
            field
            id="ru-cl"
            value={draft.cond.client ?? ''}
            onChange={(v) => setCond('client', v)}
            options={[['', 'any client'], ...clients.map((x) => [x.n, x.n] as const)]}
          />
        </Field>
      </Fields>

      {draft.k === 'route' || draft.k === 'block' ? (
        <div className="mt-4.5">
          <div className="text-sm font-semibold">{draft.k === 'route' ? 'Who may take it' : 'Who never takes it'}</div>
          <Note margin="0 0 10px">
            {draft.k === 'route'
              ? 'Tick the only people who may take a matching order.'
              : 'Tick the people a matching order must never go to.'}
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
        {noPool && draft.k === 'route' ? <b>Nobody is ticked, so every match would stay unassigned.</b> : null}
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

      <Banner tone="info" className="mt-3.5 mb-0 mx-0" title="A change assigns today’s work again">
        Saving a rule works out today’s orders again, so work already assigned can move. Test it on today’s orders first.
      </Banner>
    </>
  )
}
