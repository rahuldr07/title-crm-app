import { useStageName } from '@/domain/company/naming'
import { useId, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Assumption } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { useUi } from '@/shared/ui/UiProvider'
import { ASSIGN_STAGES } from '@/data/org'
import { STAGE_STATUS, budgetOK, timeAllowed, shareTotal, stageWindows } from '@/domain/assignment/sla'
import { useStatuses, statusColour } from '@/domain/company/statuses'
import { Due } from '@/shared/ui/Chip'
import { fmtDT, r2 } from '@/shared/lib/format'
import { addOverride, removeOverride, useBudget } from '@/domain/assignment/turnaround'
import { DataTable } from '@/shared/ui/DataTable'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { Inline, Note } from '@/shared/ui/Layout'
import { Field } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { useBook, useProducts } from '@/domain/clients/clientBook'
import { useSlaBook, slaRefusal } from '@/domain/sla/slaBook'
import { useSlaWrites } from '@/domain/sla/useSlaServer'
import { pctToShares } from '@/domain/sla/sla.map'
import type { TurnaroundDraft } from './useTurnaroundDraft'
import { riskyOrders } from '@/features/configure/company/slaRules'
import { useBudgetRisks } from '@/domain/sla/useBudgetRisks'
import { stageLabel } from '@/domain/orders/stageLabel'
import { etWall } from '@/domain/orders/orders.map'

export function StageBudgets({ draft }: { draft: TurnaroundDraft }) {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const budget = useBudget()
  const { toast } = useUi()
  const navigate = useGo()
  const stageName = useStageName()
  const statuses = useStatuses()
  const [pr, setPr] = useState('base')
  const sla = useSlaBook()
  const book = useBook()
  const writes = useSlaWrites()
  const products = useProducts()
  const live = sla.server && sla.settings !== null
  const mayManage = () => (live ? slaRefusal('manage', 'settings.workflow.manage', 'Changing stage budgets') : null)
  const shareId = useId()

  const sh = draft.sharesOf(pr)
  const tot = shareTotal(sh)
  const ok = budgetOK(sh)
  const diff = r2(100 - tot)
  const cps = stageWindows(24, budget.buffer, sh)
  const sliceOf = (st: string) => cps.find((c) => c.stage === st)?.hours ?? 0

  const spare = products.map((p) => p.id).filter((id) => !budget.over.some((o) => o.pr === id))

  const risky = sla.server ? [] : riskyOrders()
  const served = useBudgetRisks(sla.server)

  const giveOwn = async (next: string) => {
    const productId = book.products.find((p) => p.code === next)?.id
    const refused = mayManage() ?? (productId ? await writes.saveSplit(productId, pctToShares(budget.base)) : 'That product is not on the server.')
    refuse(refused)
    if (!refused) {
      setPr(next)
      toast({ title: 'Split added', rec: next, text: 'This product now has its own split.' })
    }
  }

  const dropOwn = async () => {
    const id = sla.splitIds[pr]
    const refused = mayManage() ?? (id ? await writes.removeSplit(id) : null)
    refuse(refused)
    if (!refused) {
      setPr('base')
      toast({ title: 'Split removed', rec: pr, text: 'Falls back to the default split.' })
    }
  }

  return (
    <>
      <Fault text={fault} />

      <Assumption title="The 50/11/25/10/4 split is a default, not a measurement">
        Measure a week of finished orders per department; the median is your split.
      </Assumption>

      <div className="mt-4.5 grid grid-cols-1 items-start gap-(--stack)">
        <Card padded>
          <Label as="h4">Share of the clock</Label>
          <div>
            <div className="mb-3.5">
              <Select
                style={{ width: '100%', maxWidth: 420 }}
                label="Which products this split applies to"
                value={pr}
                onChange={setPr}
                options={[
                  ['base', 'Default: products without their own split'] as const,
                  ...budget.over.map((o) => [o.pr, `${o.pr}: its own split`] as const),
                ]}
              />
            </div>

            <div className="tf-stack" role="img" aria-label={`Share of the clock: ${ASSIGN_STAGES.map((st) => `${stageName(st)} ${r2(sh[st] ?? 0)}%`).join(', ')}`}>
              {ASSIGN_STAGES.map((st) => (
                <span key={st} style={{ flexGrow: sh[st] ?? 0, background: statusColour(STAGE_STATUS[st] ?? st, statuses) }} />
              ))}
            </div>

            {ASSIGN_STAGES.map((st, i) => (
              <div key={st} className="sharerow">
                <Field layout="bare" className="sh-n" label={stageName(st)}>
                  <Input
                    field
                    bare
                    id={`${shareId}-${i}`}
                    className="sh-r h-11"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    label={`${stageName(st)} share of the clock`}
                    value={sh[st] ?? 0}
                    onChange={(e) => draft.setShare(pr, st, e.target.value)}
                  />
                </Field>
                <div className="sh-p">
                  <Input
                    mono
                    type="number"
                    min={0}
                    max={100}
                    style={{ width: 72 }}
                    label={`${stageName(st)} share as a percentage`}
                    value={sh[st] ?? 0}
                    onChange={(e) => draft.setShare(pr, st, e.target.value)}
                  />
                  <span className="text-13">%</span>
                </div>
                <span className="font-mono tabular-nums sh-h">{timeAllowed(sliceOf(st))}</span>
              </div>
            ))}

            <div className={ok ? 'tf-total tf-total--ok' : 'tf-total tf-total--bad'}>
              {ok ? (
                <>
                  <span aria-hidden="true">✓</span> Adds up to {r2(tot)}%
                </>
              ) : (
                <>
                  <b>{`${diff > 0 ? `${diff}% unallocated` : `${Math.abs(diff)}% over`} · ${r2(tot)}%`}</b>
                  <span>
                    {diff > 0
                      ? 'Unallocated time is time nobody owns, so the checkpoints will be looser than they look.'
                      : 'The stages promise more time than the clock has, so some checkpoints fall past the deadline.'}
                  </span>
                </>
              )}
            </div>

            <Field
              label="Buffer held back at the end"
              id="bufin"
              style={{ marginTop: 16 }}
            >
              <Inline gap={9}>
                <Input
                  field
                  mono
                  type="number"
                  min={0}
                  max={50}
                  style={{ width: 80 }}
                  value={draft.bufferOf()}
                  onChange={(e) => draft.setBuffer(e.target.value)}
                />
                <span className="text-13">
                  % · {timeAllowed((24 * budget.buffer) / 100)} of slack on a 24-hour order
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
                  toast({ title: 'Split added', rec: next, text: 'This product now has its own split.' })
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
                    toast({ title: 'Split removed', rec: pr, text: 'Falls back to the default split.' })
                  }}
                >
                  Remove this override
                </Btn>
                <span className="text-13 self-center">
                  {pr} orders would fall back to the default split
                </span>
              </Inline>
            )}
          </div>
        </Card>

        <Card padded>
          <Label as="h4">What each department must hit</Label>
          <div>
            <Note margin="0 0 12px">
              From arrival, on a 24-hour promise{pr === 'base' ? '' : ` (${pr})`}.
            </Note>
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
                    <td className="text-right font-mono tabular-nums">{timeAllowed(c.hours)}</td>
                    <td className="text-right font-semibold">{timeAllowed(c.by)}</td>
                  </tr>
                ))}
                <tr>
                  <td>Buffer</td>
                  <td className="text-right font-mono tabular-nums">{timeAllowed((24 * budget.buffer) / 100)}</td>
                  <td className="bg-accent-soft text-right font-semibold text-foreground">24 h</td>
                </tr>
              </tbody>
            </MatrixTable>

            <div className="mt-(--stack)">
              <Label as="h4">The same split on other promises</Label>
            </div>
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
                        <b>{H} h</b>
                        {H === 4 ? (
                          <span className="text-xs">
                            {' '}
                            rush
                          </span>
                        ) : null}
                      </td>
                      {run.map((c) => (
                        <td key={c.stage} className="text-right font-mono tabular-nums">
                          {timeAllowed(c.by)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </MatrixTable>
          </div>
        </Card>
      </div>

      {sla.server ? (
        <>
          <div className="mt-(--stack)">
            <Label as="h4">What this catches right now</Label>
          </div>
          <DataTable
            noun="orders"
            min={820}
            loading={served.loading}
            cols={[
              { l: 'Order', w: 150, f: 0 },
              { l: 'Client', w: 130, f: 0 },
              { l: 'Stage', w: 150, f: 0 },
              { l: 'Why it is flagged' },
              { l: 'Client deadline', w: 160, f: 0 },
            ]}
            rows={served.rows.map((r) => ({
              id: r.number,
              onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: r.number } }),
              c: [
                { v: r.number, id: true },
                { v: r.client_name, s: r.product_code },
                { v: stageName(stageLabel(r.stage)) },
                {
                  raw: (
                    <div className={`${r.doomed ? 'text-danger-text' : 'text-warning-text'} text-13`}>
                      {r.doomed
                        ? r.remaining_hours > 0
                          ? `The stages still to run need ${timeAllowed(r.needs_hours)} and only ${timeAllowed(r.remaining_hours)} remains, so it is short by ${timeAllowed(r.short_hours)}`
                          : `${timeAllowed(-r.remaining_hours)} past due, and the stages still to run need ${timeAllowed(r.needs_hours)}`
                        : `Past its ${stageName(stageLabel(r.stage))} checkpoint`}
                    </div>
                  ),
                },
                { v: fmtDT(etWall(r.due_at)), sort: Date.parse(r.due_at) },
              ],
            }))}
            emptyText={served.failed ? 'The list could not be read from the server.' : 'No open order has missed a department checkpoint.'}
          />
          {served.total > served.rows.length ? <p className="m-0 mt-2 text-13">Showing the {served.rows.length} due first of {served.total}.</p> : null}
        </>
      ) : (
        <>
      <div className="mt-(--stack)">
        <Label as="h4">What this catches right now</Label>
      </div>
      <DataTable
        noun="orders"
        min={820}
        cols={[
          { l: 'Order', w: 150, f: 0 },
          { l: 'Client', w: 130, f: 0 },
          { l: 'Stage', w: 150, f: 0 },
          { l: 'Why it is flagged' },
          { l: 'Client deadline', w: 160, f: 0 },
        ]}
        rows={risky.map(({ o, p, stage, sent }) => ({
          id: o.id,
          onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } }),
          c: [
            { v: o.id, id: true },
            { v: o.cl, s: o.pr },
            { v: stageName(stage ?? '—') },
            {
              raw: (
                <div className={`${p.doomed ? 'text-danger-text' : 'text-warning-text'} text-13`}>
                  {p.doomed
                    ? p.remaining > 0
                      ? `The stages still to run need ${timeAllowed(p.needs)} and only ${timeAllowed(p.remaining)} remains, so it is short by ${timeAllowed(p.short)}`
                      : `${timeAllowed(-p.remaining)} past due, and the stages still to run need ${timeAllowed(p.needs)}`
                    : `Past its ${stageName(p.rows.find((r) => r.behind)?.stage ?? '')} checkpoint`}
                </div>
              ),
            },
            { raw: <Due at={o.due} sent={sent} standing={o.srv?.standing} zone="ET" />, sort: +o.due },
          ],
        }))}
        emptyText="No open order has missed a department checkpoint."
      />
        </>
      )}
    </>
  )
}
