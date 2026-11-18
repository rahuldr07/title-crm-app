import { useStageName } from '@/domain/company/naming'
import { useId, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Assumption } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { ASSIGN_STAGES } from '@/data/org'
import { STAGE_STATUS, budgetOK, hh, shareTotal, stageWindows } from '@/domain/assignment/sla'
import { useStatuses, statusColour } from '@/domain/company/statuses'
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
  const statuses = useStatuses()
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
      toast({ title: 'Split saved' })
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

      <div className="mt-4.5 grid grid-cols-1 items-start gap-5 min-[1081px]:grid-cols-2">
        <Card>
          <CardHead title="Share of the clock" />
          <CardBody>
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
                    suffix="%"
                    style={{ width: 62 }}
                    label={`${stageName(st)} share as a percentage`}
                    value={sh[st] ?? 0}
                    onChange={(e) => setStage(st, e.target.value)}
                  />
                </div>
                <span className="font-mono tabular-nums sh-h">{hh(sliceOf(st))}</span>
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

            {live && draft[pr] ? (
              <Inline align={false} gap={8} className="mt-3">
                <Btn size="sm" disabled={!ok} why="The stage shares do not add up to 100 yet." onClick={() => void saveSplit()}>
                  Save split
                </Btn>
                <Btn variant="outline" size="sm" onClick={() => setDraft(({ [pr]: _gone, ...rest }) => rest)}>
                  Discard
                </Btn>
                <span className="text-13 self-center">
                  {ok ? 'Unsaved change' : 'The server only saves a split that adds up to 100%'}
                </span>
              </Inline>
            ) : null}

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
                  defaultValue={budget.buffer}
                  key={`buf-${budget.buffer}`}
                  onBlur={(e) => (live ? void saveBuffer(e.target.value) : refuse(setBuffer(me, e.target.value)))}
                />
                <span className="text-13">
                  % · {hh((24 * budget.buffer) / 100)} of slack on a 24h order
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
          </CardBody>
        </Card>

        <Card>
          <CardHead title="What each department must hit" />
          <CardBody>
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
                    <td className="text-right font-mono tabular-nums">{hh(c.hours)}</td>
                    <td className="text-right font-semibold">{hh(c.by)}</td>
                  </tr>
                ))}
                <tr>
                  <td>Buffer</td>
                  <td className="text-right font-mono tabular-nums">{hh((24 * budget.buffer) / 100)}</td>
                  <td className="bg-tone-brand-soft text-right font-semibold text-primary">24h</td>
                </tr>
              </tbody>
            </MatrixTable>

            <div className="mt-5">
              <Label>The same split on other promises</Label>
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
                        <b>{H}h</b>
                        {H === 4 ? (
                          <span className="text-xs">
                            {' '}
                            rush
                          </span>
                        ) : null}
                      </td>
                      {run.map((c) => (
                        <td key={c.stage} className="text-right font-mono tabular-nums">
                          {hh(c.by)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </MatrixTable>
          </CardBody>
        </Card>
      </div>

      <SectionHead>What this catches right now</SectionHead>
      <DataTable
        noun="orders"
        numbered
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
            { v: o.id, mono: true },
            { v: o.cl, s: o.pr },
            { v: stageName(stage ?? '—') },
            {
              raw: (
                <div className={`${p.doomed ? 'text-destructive-strong' : 'text-warning-strong'} text-13`}>
                  {p.doomed
                    ? p.remaining > 0
                      ? `The stages still to run need ${hh(p.needs)} and only ${hh(p.remaining)} remains, so it is short by ${hh(p.short)}`
                      : `${hh(-p.remaining)} past due, and the stages still to run need ${hh(p.needs)}`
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
  )
}
