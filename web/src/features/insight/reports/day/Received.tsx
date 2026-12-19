import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { ColumnChart } from '@/shared/ui/BarCharts'
import { hourGroups } from './intake'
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
import { TZ, fmtDate, parseIso } from '@/shared/lib/format'
import { receivedCsv } from '@/features/insight/reports/reportCsv'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { useClients } from '@/domain/company/clients'
import { Note } from '@/shared/ui/Layout'
import { useVariant } from '@/shared/lib/appearance'

const val = (n: number) => (n ? <b className="tabular-nums">{n}</b> : <span className="text-foreground">—</span>)

const FOCI = ['all', 'done', 'wip', 'clients']

export function Received({ day, initialFocus }: { day: string; initialFocus?: string | undefined }) {
  const books = useClients()
  const stageName = useStageName()
  const phone = useMediaQuery('(max-width: 639px)')
  const reference = useVariant() === 'reference'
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
  const stages = STAGES.filter((st) => os.some((o) => stageOf(o) === st))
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
            title: reference ? 'Completed' : 'Done already',
            value: <span className="text-success-text">{done}</span>,
            ...(reference ? { tone: 'ok' as const } : {}),
            detail: `${os.length ? Math.round((done / os.length) * 100) : 0}% of these orders`,
            count: done,
          },
          {
            key: 'wip',
            title: 'Work in progress',
            value: <span className={wip ? 'text-warning-text' : ''}>{wip}</span>,
            tone: wip ? 'warn' : undefined,
            detail: reference ? 'Not yet completed' : 'still moving through the stages',
            count: wip,
          },
          {
            key: 'clients',
            title: 'Clients ordering',
            value: clients.length,
            detail: `of ${books.length} ${reference ? 'clients' : 'on the books'}`,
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
          {os.length ? (
            <Card top={18}>
              <CardHead title={`Orders in and out, by hour (${TZ})`} />
              <CardBody>
                <ColumnChart
                  label={`Orders received ${on} and the ones sent to the client, by hour of the day, ${TZ}`}
                  series={[
                    { name: 'Received', tone: 'accent' },
                    { name: 'Sent to the client', tone: 'green' },
                  ]}
                  groups={hourGroups(os)}
                />
              </CardBody>
            </Card>
          ) : null}
          {!reference ? <SectionHead>By client, and the stage each order is in now</SectionHead> : phone && clients.length ? <SectionHead>Orders by client and stage</SectionHead> : null}
          {phone && clients.length ? (
            <PhoneCards
              label="Orders by client and current stage"
              rows={[
                { id: 'all', title: 'All clients', list: os, done },
                ...clients.map((c) => {
                  const mine = os.filter((o) => o.cl === c)
                  const cd = mine.filter((o) => !stageOf(o)).length
                  return { id: c, title: c, list: mine, done: cd }
                }),
              ].map((r) => ({
                id: r.id,
                title: r.title,
                facts: [
                  ['Received', r.list.length],
                  ['Completed', val(r.done)],
                  ['WIP', val(r.list.length - r.done)],
                  ...stages.flatMap((st): [string, number][] => {
                    const n = r.list.filter((o) => stageOf(o) === st).length
                    return n ? [[stageName(st), n]] : []
                  }),
                ],
              }))}
            />
          ) : (
          <Card {...(reference ? { collapsible: true, defaultOpen: false, top: 16 } : {})}>
            {reference ? <CardHead title="Orders by client and stage" /> : null}
            <MatrixTable label="Orders by client and current stage" min={880}>
              <thead>
                <tr>
                  <Th>Client</Th>
                  <Th num>Received</Th>
                  <Th num>Completed</Th>
                  <Th num>WIP</Th>
                  {stages.map((c) => (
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
                        <td className="tf-cell-num font-semibold bg-surface2">{mine.length - cd || '—'}</td>
                        {stages.map((st) => (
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
                      colSpan={stages.length + 4}
                      className="text-foreground p-5.5 text-center"
                    >
                      No orders received on {scope}.
                    </td>
                  </tr>
                )}
                {clients.length ? (
                  <tr>
                    <td className="font-semibold">All clients</td>
                    <td className="tf-cell-num font-semibold bg-surface2">{os.length}</td>
                    <td className="tf-cell-num font-semibold bg-surface2">{done || '—'}</td>
                    <td className="tf-cell-num font-semibold bg-surface2">{wip || '—'}</td>
                    {stages.map((st) => (
                      <td className="tf-cell-num font-semibold bg-surface2" key={st}>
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
            Only the orders received {on}. The board and Overview count every open order, so their stage figures are larger.
          </Note>

          {!reference ? <SectionHead>By client and product</SectionHead> : phone && clients.length ? <SectionHead>Orders by client and product</SectionHead> : null}
          {phone && clients.length ? (
            <PhoneCards
              label="Orders by client and product"
              rows={[
                { id: 'all', title: 'All clients', list: os },
                ...clients.map((c) => ({ id: c, title: c, list: os.filter((o) => o.cl === c) })),
              ].map((r) => ({
                id: r.id,
                title: r.title,
                facts: [
                  ['Total', r.list.length],
                  ...products.flatMap((p): [string, number][] => {
                    const n = ofProduct(r.list, p)
                    return n ? [[PRODUCTS.find((x) => x.id === p)?.n ?? p, n]] : []
                  }),
                ],
              }))}
            />
          ) : (
          <Card {...(reference ? { collapsible: true, defaultOpen: false, top: 16 } : {})}>
            {reference ? <CardHead title="Orders by client and product" /> : null}
            <MatrixTable label="Orders by client and product" min={reference ? 200 + products.length * 60 : 260 + products.length * 72}>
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
                      <td className="tf-cell-num font-semibold bg-surface2">{mine.length}</td>
                    </tr>
                  )
                })}
                {clients.length ? (
                  <tr>
                    <td className="font-semibold">All clients</td>
                    {products.map((p) => (
                      <td className="tf-cell-num font-semibold bg-surface2" key={p}>
                        {os.filter((o) => o.pr === p).length || '—'}
                      </td>
                    ))}
                    <td className="tf-cell-num font-semibold bg-surface2">{os.length}</td>
                  </tr>
                ) : null}
              </tbody>
            </MatrixTable>
          </Card>
          )}
          {products.length ? (
            <Note top={10}>
              {products.flatMap((p) => { const n = PRODUCTS.find((x) => x.id === p)?.n ?? p; return n.startsWith(p) ? [] : [`${p}: ${n}`] }).join(' · ')}
            </Note>
          ) : null}
        </>
      ) : null}
    </>
  )
}
