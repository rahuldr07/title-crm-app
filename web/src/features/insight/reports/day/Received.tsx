import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { BarRow } from '@/shared/ui/Bar'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Card, Label } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { FocusHead, FocusKpis } from '@/features/insight/reports/FocusKpis'
import { PhoneCards } from '@/features/insight/reports/PhoneCards'
import { ReceivedClients } from './ReceivedClients'
import { ReceivedOrders } from './ReceivedOrders'
import { curStageOf } from '@/domain/assignment/sla'
import { useOrders, type EditedOrder } from '@/domain/orders/orders'
import { receivedDays, receivedOn } from '@/domain/orders/received'
import { ASSIGN_STAGES, STAGES } from '@/data/org'
import { PRODUCTS } from '@/data/catalog'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { receivedCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { useClients } from '@/domain/company/clients'
import { Note } from '@/shared/ui/Layout'
import { Chip } from '@/shared/ui/Chip'

const val = (n: number) => (n ? <b className="font-mono tabular-nums">{n}</b> : <span className="text-muted-foreground">—</span>)

const FOCI = ['all', 'done', 'wip', 'clients']

export function Received({ day, initialFocus }: { day: string; initialFocus?: string | undefined }) {
  const books = useClients()
  const stageName = useStageName()
  const phone = useMediaQuery('(max-width: 639px)')
  const orders = useOrders()
  const [focus, setFocus] = useState(initialFocus && FOCI.includes(initialFocus) ? initialFocus : 'all')

  const os = receivedOn(orders, day)
  useReportExport(() => receivedCsv(os))
  const scope = day === 'all' ? `all ${receivedDays(orders).length} days` : fmtDate(parseIso(day))
  const on = `${day === 'all' ? 'in' : 'on'} ${scope}`
  const stageOf = (o: EditedOrder) => curStageOf(o)

  const done = os.filter((o) => !stageOf(o)).length
  const wip = os.length - done
  const clients = [...new Set(os.map((o) => o.cl))].sort()
  const products = PRODUCTS.map((p) => p.id).filter((id) => os.some((o) => o.pr === id))
  const cell = (c: string, st: string) => os.filter((o) => o.cl === c && stageOf(o) === st).length
  const ofProduct = (list: EditedOrder[], p: string) => list.filter((o) => o.pr === p).length

  return (
    <>
      <FocusKpis
        focus={focus}
        onFocus={setFocus}
        cards={[
          { key: 'all', title: 'Orders received', value: os.length, detail: scope, count: os.length },
          {
            key: 'done',
            title: 'Completed',
            value: <span className="text-success-strong">{done}</span>,
            detail: `${os.length ? Math.round((done / os.length) * 100) : 0}% of intake`,
            count: done,
          },
          {
            key: 'wip',
            title: 'Work in progress',
            value: <span className={wip ? 'text-warning-strong' : ''}>{wip}</span>,
            tone: wip ? 'warn' : undefined,
            detail: 'still moving through the stages',
            count: wip,
          },
          {
            key: 'clients',
            title: 'Clients ordering',
            value: clients.length,
            detail: `of ${books.length} on the books`,
            count: clients.length,
          },
        ]}
      />

      {focus === 'clients' ? (
        <ReceivedClients os={os} clients={clients} books={books} scope={scope} on={on} onBack={() => setFocus('all')} />
      ) : null}

      {focus === 'done' || focus === 'wip' ? (
        <>
          {(() => {
            const list = focus === 'done' ? os.filter((o) => !stageOf(o)) : os.filter((o) => stageOf(o))
            return (
              <>
                <FocusHead
                  title={
                    focus === 'done'
                      ? `The ${list.length} completed — ${scope}`
                      : `The ${list.length} still in progress — ${scope}`
                  }
                  onBack={() => setFocus('all')}
                >
                  {focus === 'wip'
                    ? 'Grouped by the stage each one is sitting in right now.'
                    : 'Through every department and ready to send.'}
                </FocusHead>
                {focus === 'wip'
                  ? ASSIGN_STAGES.filter((st) => list.some((o) => stageOf(o) === st)).map((st) => {
                      const g = list.filter((o) => stageOf(o) === st)
                      return (
                        <div key={st}>
                          <SectionHead>
                            {stageName(st)} — {g.length}
                          </SectionHead>
                          <ReceivedOrders list={g} emptyText={`Nothing is sitting in ${stageName(st)} right now.`} />
                        </div>
                      )
                    })
                  : (
                      <>
                        <SectionHead>Completed</SectionHead>
                        <ReceivedOrders
                          list={list}
                          emptyText={`Nothing received on ${scope} has been completed yet. Open Work in progress above to see where it is sitting.`}
                        />
                      </>
                    )}
              </>
            )
          })()}
        </>
      ) : null}

      {focus === 'all' ? (
        <>
          <SectionHead>By client and stage</SectionHead>
          <Note bottom={10}>Where every order received is sitting right now.</Note>
          {phone && clients.length ? (
            <PhoneCards
              label="Orders by client and current stage"
              rows={[
                ...clients.map((c) => {
                  const mine = os.filter((o) => o.cl === c)
                  const cd = mine.filter((o) => !stageOf(o)).length
                  return { id: c, title: c, list: mine, done: cd }
                }),
                ...(clients.length ? [{ id: 'all', title: 'All clients', list: os, done }] : []),
              ].map((r) => ({
                id: r.id,
                title: r.title,
                facts: [
                  ['Received', r.list.length],
                  ['Completed', val(r.done)],
                  ['WIP', val(r.list.length - r.done)],
                  ...STAGES.flatMap((st): [string, number][] => {
                    const n = r.list.filter((o) => stageOf(o) === st).length
                    return n ? [[stageName(st), n]] : []
                  }),
                ],
              }))}
            />
          ) : (
          <Card>
            <MatrixTable label="Orders by client and current stage" min={880}>
              <thead>
                <tr>
                  <Th>Client</Th>
                  <Th num>Received</Th>
                  <Th num>Completed</Th>
                  <Th num>WIP</Th>
                  {STAGES.map((c) => (
                    <Th key={c} num>
                      {stageName(c)}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clients.length ? (
                  clients.map((c) => {
                    const mine = os.filter((o) => o.cl === c)
                    const cd = mine.filter((o) => !stageOf(o)).length
                    return (
                      <tr key={c}>
                        <td>
                          <b>{c}</b>
                        </td>
                        <td className="tf-cell-num">{val(mine.length)}</td>
                        <td className="tf-cell-num">{val(cd)}</td>
                        <td className="tf-cell-num font-bold bg-muted">{mine.length - cd || '—'}</td>
                        {STAGES.map((st) => (
                          <td className="tf-cell-num" key={st} title={`${c}: ${cell(c, st)} in ${stageName(st)}`}>
                            {val(cell(c, st))}
                          </td>
                        ))}
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={STAGES.length + 4}
                      className="text-muted-foreground p-5.5 text-center"
                    >
                      No orders received on {scope}.
                    </td>
                  </tr>
                )}
                {clients.length ? (
                  <tr>
                    <td className="font-bold">All clients</td>
                    <td className="tf-cell-num font-bold bg-muted">{os.length}</td>
                    <td className="tf-cell-num font-bold bg-muted">{done || '—'}</td>
                    <td className="tf-cell-num font-bold bg-muted">{wip || '—'}</td>
                    {STAGES.map((st) => (
                      <td className="tf-cell-num font-bold bg-muted" key={st}>
                        {os.filter((o) => stageOf(o) === st).length || '—'}
                      </td>
                    ))}
                  </tr>
                ) : null}
              </tbody>
            </MatrixTable>
          </Card>
          )}
          <Note top={10}>
            A stage column counts orders <i>currently</i> in that stage, so the stage columns add up to WIP, and
            WIP plus Completed equals Received. {stageName('Doc Req')} is raised by hand when a document is missing, which is why it is usually
            empty.
          </Note>

          <SectionHead>By client and product</SectionHead>
          <Note bottom={10}>What kind of work came in.</Note>
          {phone && clients.length ? (
            <PhoneCards
              label="Orders by client and product"
              rows={[
                ...clients.map((c) => ({ id: c, title: c, list: os.filter((o) => o.cl === c) })),
                ...(clients.length ? [{ id: 'all', title: 'All clients', list: os }] : []),
              ].map((r) => ({
                id: r.id,
                title: r.title,
                facts: [
                  ...products.flatMap((p): [string, number][] => {
                    const n = ofProduct(r.list, p)
                    return n ? [[p, n]] : []
                  }),
                  ['Total', r.list.length],
                ],
              }))}
            />
          ) : (
          <Card>
            <MatrixTable label="Orders by client and product" min={260 + products.length * 72}>
              <thead>
                <tr>
                  <Th>Client</Th>
                  {products.map((p) => (
                    <Th
                      key={p}
                      num
                      title={PRODUCTS.find((x) => x.id === p)?.n ?? p}
                    >
                      {p}
                    </Th>
                  ))}
                  <Th num>Total</Th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => {
                  const mine = os.filter((o) => o.cl === c)
                  return (
                    <tr key={c}>
                      <td>
                        <b>{c}</b>
                      </td>
                      {products.map((p) => (
                        <td className="tf-cell-num" key={p} title={`${c} · ${p}`}>
                          {val(mine.filter((o) => o.pr === p).length)}
                        </td>
                      ))}
                      <td className="tf-cell-num font-bold bg-muted">{mine.length}</td>
                    </tr>
                  )
                })}
                {clients.length ? (
                  <tr>
                    <td className="font-bold">All clients</td>
                    {products.map((p) => (
                      <td className="tf-cell-num font-bold bg-muted" key={p}>
                        {os.filter((o) => o.pr === p).length || '—'}
                      </td>
                    ))}
                    <td className="tf-cell-num font-bold bg-muted">{os.length}</td>
                  </tr>
                ) : null}
              </tbody>
            </MatrixTable>
          </Card>
          )}

          {products.length ? (
            <Card padded top={14}>
              <Label>Product mix, {scope}</Label>
              {products
                .map((p) => ({ p, n: os.filter((o) => o.pr === p).length }))
                .sort((a, b) => b.n - a.n)
                .map((r) => (
                  <BarRow
                    key={r.p}
                    cols="minmax(14rem, max-content) 1fr 74px"
                    padding="5px 0"
                    label={
                      <>
                        <Chip kind="n" plain>
                          <span className="font-mono">{r.p}</span>
                        </Chip>{' '}
                        <span className="text-13">{PRODUCTS.find((x) => x.id === r.p)?.n}</span>
                      </>
                    }
                    value={r.n}
                    max={os.length}
                    right={
                      <>
                        {r.n} · {os.length ? Math.round((r.n / os.length) * 100) : 0}%
                      </>
                    }
                  />
                ))}
            </Card>
          ) : null}
        </>
      ) : null}
    </>
  )
}
