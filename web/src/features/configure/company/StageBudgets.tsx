import { useStageName } from '@/domain/company/naming'
import { useId, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { SecHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { ASSIGN_STAGES } from '@/data/org'
import { budgetOK, hh, shareTotal, stageWindows } from '@/domain/assignment/sla'
import { Due } from '@/shared/ui/Chip'
import { r2 } from '@/shared/lib/format'
import { addOverride, removeOverride, setBuffer, setShare, useBudget } from '@/domain/assignment/turnaround'
import { DataTable } from '@/shared/ui/DataTable'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { Inline, Note } from '@/shared/ui/Layout'
import { Field } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { cx } from '@/shared/ui/style'
import { useBook, useProducts } from '@/domain/clients/clientBook'
import { useSlaBook, slaRefusal } from '@/domain/sla/slaBook'
import { useSlaWrites } from '@/domain/sla/useSlaServer'
import { pctToShares } from '@/domain/sla/sla.map'
import { riskyOrders } from '@/features/configure/company/slaRules'

export function StageBudgets() {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const budget = useBudget()
  const { toast } = useUi()
  const navigate = useGo()
  const stageName = useStageName()
  const [pr, setPr] = useState('base')
  const [draft, setDraft] = useState<Record<string, Record<string, number>>>({})
  const sla = useSlaBook()
  const book = useBook()
  const writes = useSlaWrites()
  const products = useProducts()
  const live = sla.server && sla.settings !== null
  const mayManage = () => (live ? slaRefusal('manage', 'settings.workflow.manage', 'Changing stage budgets') : null)
  const shareId = useId()

  const ov = pr === 'base' ? null : budget.over.find((x) => x.pr === pr)
  const saved = ov ? ov.shares : budget.base
  const sh = live ? (draft[pr] ?? saved) : saved
  const tot = shareTotal(sh)
  const ok = budgetOK(sh)
  const diff = r2(100 - tot)
  const cps = stageWindows(24, budget.buffer, sh)
  const sliceOf = (st: string) => cps.find((c) => c.stage === st)?.hours ?? 0

  const spare = products.map((p) => p.id).filter((id) => !budget.over.some((o) => o.pr === id))

  const risky = riskyOrders()

  const setStage = (st: string, v: string) => {
    if (!live) return refuse(setShare(me, pr, st, v))
    const n = Math.max(0, Math.min(100, parseFloat(v)))
    if (Number.isFinite(n)) setDraft((d) => ({ ...d, [pr]: { ...sh, [st]: n } }))
  }

  const saveSplit = async () => {
    const shares = pctToShares(sh)
    const denied = mayManage()
    const productId = book.products.find((p) => p.code === pr)?.id
    const refused = denied ?? (pr === 'base' ? await writes.change({ shares }) : productId ? await writes.saveSplit(productId, shares) : 'That product is not on the server.')
    refuse(refused)
    if (!refused) {
      setDraft(({ [pr]: _gone, ...rest }) => rest)
      toast('Split saved')
    }
  }

  const saveBuffer = async (v: string) => {
    const n = parseFloat(v)
    if (!Number.isFinite(n) || n < 0 || n > 50) return refuse('The buffer is a number from 0 to 50.')
    if (n === budget.buffer) return
    refuse(mayManage() ?? (await writes.change({ buffer_bps: Math.round(n * 100) })))
  }

  const giveOwn = async (next: string) => {
    const productId = book.products.find((p) => p.code === next)?.id
    const refused = mayManage() ?? (productId ? await writes.saveSplit(productId, pctToShares(budget.base)) : 'That product is not on the server.')
    refuse(refused)
    if (!refused) {
      setPr(next)
      toast(`${next} now has its own split`)
    }
  }

  const dropOwn = async () => {
    const id = sla.splitIds[pr]
    const refused = mayManage() ?? (id ? await writes.removeSplit(id) : null)
    refuse(refused)
    if (!refused) {
      setPr('base')
      toast(`${pr} falls back to the default split`)
    }
  }

  return (
    <>
      <Fault text={fault} />
      <SecHead sub="Where due dates come from. Change a number here and every new order moves with it." />

      <Assumption title="The 50/11/25/10/4 split is a default, not a measurement">
        The shares follow how the work reads, not how long it takes.{' '}
        <b>Take a week of finished orders and measure how long each department held them</b> — the
        median is your split. Until then every checkpoint below is the right shape but not yet your
        numbers.
      </Assumption>

      <Banner
        kind="b"
        icon="◷"
        title="A client promise of 24 hours is not a Search department promise of 24 hours"
      >
        If Search finishes in the 23rd hour, {stageName('Search QC')}, Typing, {stageName('Typing QC')} and {stageName('RTS')} have one hour
        between them — which is not a schedule, it’s a hope. Splitting the clock gives each
        department its own checkpoint, and lets the system say an order is unrecoverable at hour 11
        instead of hour 23.
      </Banner>

      <div className="two mt-4.5">
        <Card padded>
          <Label>Share of the clock</Label>
          <div className="mt-2.5 mb-3.5 mx-0">
            <Select
              style={{ width: '100%', maxWidth: 420 }}
              label="Which products this split applies to"
              value={pr}
              onChange={setPr}
              options={[
                ['base', 'Default — every product without its own split'] as const,
                ...budget.over.map((o) => [o.pr, `${o.pr} — its own split`] as const),
              ]}
            />
          </div>

          {ASSIGN_STAGES.map((st, i) => (
            <div key={st} className="sharerow">
              <Field layout="bare" className="sh-n" label={stageName(st)}>
                <Input
                  field
                  bare
                  id={`${shareId}-${i}`}
                  className="sh-r"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  label={`${stageName(st)} share of the clock`}
                  value={sh[st] ?? 0}
                  onChange={(e) => setStage(st, e.target.value)}
                />
              </Field>
              <div className="sh-p">
                <Input
                  mono
                  type="number"
                  min={0}
                  max={100}
                  style={{ width: 62 }}
                  label={`${stageName(st)} share as a percentage`}
                  value={sh[st] ?? 0}
                  onChange={(e) => setStage(st, e.target.value)}
                />
                <span className="gr text-label">
                  %
                </span>
              </div>
              <span className="mono gr sh-h">{hh(sliceOf(st))}</span>
            </div>
          ))}

          <div
            className="rw mt-3 rounded-md p-3"
            style={{ background: ok ? 'var(--oktint)' : 'var(--warntint)' }}
          >
            <span className={cx(ok ? 'ok' : 'warn', 'text-lead')}>
              {ok ? '✓' : '⚠'}
            </span>
            <span>
              <b>
                {ok
                  ? 'The split accounts for the whole clock'
                  : diff > 0
                    ? `${diff}% unallocated`
                    : `${Math.abs(diff)}% over`}
              </b>
              <div className="sd">
                {ok
                  ? 'Every hour of the working window belongs to a department.'
                  : diff > 0
                    ? 'Unallocated time is time nobody owns — the checkpoints will be looser than they look.'
                    : 'The stages promise more time than the clock has. Checkpoints past the deadline are meaningless.'}
              </div>
            </span>
            <span className={`mono ${ok ? 'ok' : 'warn'} font-bold`}>
              {r2(tot)}%
            </span>
          </div>

          {live && draft[pr] ? (
            <Inline align={false} gap={8} className="mt-3">
              <Btn size="sm" disabled={!ok} why="The stage shares do not add up to 100 yet." onClick={() => void saveSplit()}>
                Save split
              </Btn>
              <Btn variant="outline" size="sm" onClick={() => setDraft(({ [pr]: _gone, ...rest }) => rest)}>
                Discard
              </Btn>
              <span className="gr text-label self-center">
                {ok ? 'Unsaved change' : 'The server only saves a split that adds up to 100%'}
              </span>
            </Inline>
          ) : null}

          <Field
            label="Buffer held back at the end"
            id="bufin"
            style={{ marginTop: 16 }}
            hint={
              <>
                The stages divide the remaining {100 - budget.buffer}%. Without a buffer the last upload lands
                on the deadline itself, and any hiccup is a breach.
              </>
            }
          >
            <Inline gap={9}>
              <Input
                field
                mono
                type="number"
                min={0}
                max={50}
                style={{ width: 80 }}
                defaultValue={budget.buffer}
                key={`buf-${budget.buffer}`}
                onBlur={(e) => (live ? void saveBuffer(e.target.value) : refuse(setBuffer(me, e.target.value)))}
              />
              <span className="gr text-small">
                % · on a 24h order that is {hh((24 * budget.buffer) / 100)} of slack before the
                client is let down
              </span>
            </Inline>
          </Field>

          {pr === 'base' ? (
            <Btn
              variant="outline"
              size="sm"
              className="mt-3.5"
              disabled={!spare.length} why="Every product already has its own split."
              onClick={() => {
                const [next] = spare
                if (!next) return
                if (live) return void giveOwn(next)
                refuse(addOverride(me, next))
                setPr(next)
                toast(`${next} now has its own split`)
              }}
            >
              ＋ Give a product its own split
            </Btn>
          ) : (
            <Inline align={false} gap={8} className="mt-3.5">
              <Btn
                variant="outline"
                size="sm"
                onClick={() => {
                  if (live) return void dropOwn()
                  refuse(removeOverride(me, pr))
                  setPr('base')
                  toast(`${pr} falls back to the default split`)
                }}
              >
                Remove this override
              </Btn>
              <span className="gr text-label self-center">
                {pr} orders would fall back to the default split
              </span>
            </Inline>
          )}
        </Card>

        <Card padded>
          <Label>What each department must hit</Label>
          <Note margin="6px 0 12px">
            Cumulative, measured from when the order arrived. Shown for a 24-hour promise
            {pr === 'base' ? '' : ` on a ${pr}`}.
          </Note>
          <div className="tsc">
            <MatrixTable label="Checkpoint each department must hit" min={340}>
              <thead>
                <tr>
                  <Th>Department</Th>
                  <Th num>Its slice</Th>
                  <Th num>Done by</Th>
                </tr>
              </thead>
              <tbody>
                {cps.map((c) => (
                  <tr key={c.stage}>
                    <td>
                      <b>{stageName(c.stage)}</b>
                    </td>
                    <td className="n mono">{hh(c.hours)}</td>
                    <td className="tot">{hh(c.by)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="gr">Buffer</td>
                  <td className="n mono gr">{hh((24 * budget.buffer) / 100)}</td>
                  <td className="tot corner">24h</td>
                </tr>
              </tbody>
            </MatrixTable>
          </div>

          <div className="mt-5">
            <Label>The same split on other promises</Label>
          </div>
          <div className="tsc">
            <MatrixTable label="Checkpoints on other turnaround promises" min={340}>
              <thead>
                <tr>
                  <Th>Promise</Th>
                  {ASSIGN_STAGES.map((st) => (
                    <Th key={st} num>
                      {stageName(st)}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[4, 24, 48, 72].map((H) => {
                  const run = stageWindows(H, budget.buffer, sh)
                  return (
                    <tr key={H}>
                      <td>
                        <b>{H}h</b>
                        {H === 4 ? (
                          <span className="gr text-eyebrow">
                            {' '}
                            rush
                          </span>
                        ) : null}
                      </td>
                      {run.map((c) => (
                        <td key={c.stage} className="n mono">
                          {hh(c.by)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </MatrixTable>
          </div>
          <Note top={10}>
            Because the split is a percentage, a 4-hour rush is governed by the same setting as a
            72-hour full search. Watch the rush row: {stageName(ASSIGN_STAGES[1] ?? '')} gets{' '}
            {hh(stageWindows(4, budget.buffer, sh)[1]?.hours ?? 0)}. If that is
            unrealistic, a rush needs its own split rather than a smaller slice of the same one.
          </Note>
        </Card>
      </div>

      <h2 className="sec">What this catches right now</h2>
      <DataTable
        noun="orders"
        numbered
        min={820}
        cols={[
          { l: 'Order', w: 150, f: 0 },
          { l: 'Client', w: 130, f: 0 },
          { l: 'Stage', w: 150, f: 0 },
          { l: 'Why it is flagged' },
          { l: 'Deadline', w: 150, f: 0 },
        ]}
        rows={risky.map(({ o, p, stage, sent }) => ({
          id: o.id,
          onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } }),
          c: [
            { v: o.id, mono: true },
            { v: o.cl, s: o.pr },
            { v: stageName(stage ?? '—') },
            {
              raw: (
                <div className={`v ${p.doomed ? 'bad' : 'warn'} text-small`}>
                  {p.doomed
                    ? `The stages still to run need ${hh(p.needs)} and only ${
                        p.remaining > 0 ? hh(p.remaining) : '0h'
                      } remains — short by ${hh(p.short)}`
                    : `Past its ${stageName(p.rows.find((r) => r.behind)?.stage ?? '')} checkpoint`}
                </div>
              ),
            },
            { raw: <Due at={o.due} sent={sent} standing={o.srv?.standing} zone="ET" />, sort: +o.due },
          ],
        }))}
        emptyText="No open order has missed a departmental checkpoint. Raise a share above and this list will fill — it is computed, not stored."
      />
      {risky.length ? (
        <Note top={10}>
          Every one of these was knowable hours ago. Without stage budgets none of them is visible
          until the client deadline itself passes.
        </Note>
      ) : null}
    </>
  )
}
