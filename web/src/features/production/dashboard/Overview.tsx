import type { ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { Empty } from '@/shared/ui/Banner'
import { BarList, type BarListRow } from '@/shared/ui/BarCharts'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import type { Need } from './dashboard'

export function OverviewHead({ sub, add }: { sub: string; add?: boolean }) {
  const navigate = useGo()
  const { me } = useSession()
  const main = useVariant() === 'main'
  return (
    <PageHead
      {...(main ? { greet: `Hello, ${me.n.split(' ')[0]}` } : {})}
      title="Overview"
      sub={sub}
      actions={add ? (
        main ? (
          <Btn onClick={() => navigate({ to: '/orders/new' })}>New order</Btn>
        ) : (
          <Btn variant="primary" onClick={() => navigate({ to: '/orders/new' })}>
            ＋ New order
          </Btn>
        )
      ) : undefined}
    />
  )
}

export function Needs({ needs }: { needs: readonly Need[] }) {
  const navigate = useGo()
  if (useVariant() === 'main') {
    return (
      <section>
        <SectionHead>Needs you now</SectionHead>
        {needs.length ? (
          <List>
            {needs.map((r) => (
              <ListItem
                key={r.key}
                icon={<span className="block min-w-9 text-center text-page font-medium tabular-nums">{r.n}</span>}
                title={r.title}
                detail={r.detail}
                right={<span className="text-13 font-semibold whitespace-nowrap text-primary">{r.go} ›</span>}
                onClick={() => navigate(r.to)}
              />
            ))}
          </List>
        ) : (
          <Card>
            <Empty good title="Nothing needs you right now">
              No late orders, every stage has a person, and your inbox is empty.
            </Empty>
          </Card>
        )}
      </section>
    )
  }
  return (
    <Card>
      <CardHead title="Needs your attention" />
      {needs.length ? (
        <List bare>
          {needs.map((r) => (
            <ListItem
              key={r.key}
              icon={<span className="grid size-9 place-items-center rounded-ctl bg-accent-soft text-lg font-semibold text-accent-text tabular-nums">{r.n}</span>}
              title={r.title}
              detail={r.detail}
              right={<span className="text-13 font-semibold whitespace-nowrap text-primary">{r.go} →</span>}
              onClick={() => navigate(r.to)}
            />
          ))}
        </List>
      ) : (
        <Empty good title="Nothing needs you right now">
          No late orders, every stage has a person, and your inbox is empty.
        </Empty>
      )}
    </Card>
  )
}

function BarCard({ title, link, onLink, label, rows, max, note }: { title: string; link: string; onLink: () => void; label: string; rows: BarListRow[]; max: number; note: ReactNode }) {
  return (
    <Card>
      <CardHead title={title} actions={<LinkButton onClick={onLink}>{link}</LinkButton>} />
      <CardBody>
        {rows.length ? <BarList label={label} rows={rows} max={max} /> : null}
        <Note top={rows.length ? 16 : 0}>{note}</Note>
      </CardBody>
    </Card>
  )
}

export function WorkCards({ needs, stages, waiting, load }: { needs: readonly Need[]; stages: BarListRow[]; waiting: string; load: { lines: readonly { dept: string; room: string; sub: string; avail?: string; given?: string }[]; note?: string } | null }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  return (
    <div className="mt-(--stack) grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 min-[1080px]:grid-cols-2">
      {reference ? <Needs needs={needs} /> : null}
      <BarCard
        title={reference ? 'Open orders by stage' : 'Where the open orders are'}
        link={reference ? 'Open the board →' : 'Open the board'}
        onLink={() => navigate({ to: '/orders', search: { view: 'board' } })}
        label="Open orders by stage, as the board counts them"
        rows={stages}
        max={Math.max(0, ...stages.map((r) => Number(r.value) || 0))}
        note={waiting}
      />
      {load && !reference ? (
        <Card>
          <CardHead title="Room today" actions={<LinkButton onClick={() => navigate({ to: '/team', search: { tab: 'load' } })}>See each person</LinkButton>} />
          {load.lines.length ? (
            <List bare>
              {load.lines.map((l) => (
                <ListItem key={l.dept} title={l.dept} detail={l.sub} right={<span className="text-13 font-semibold whitespace-nowrap">{l.room}</span>} />
              ))}
            </List>
          ) : null}
          {load.note ? (
            <CardBody>
              <Note>{load.note}</Note>
            </CardBody>
          ) : null}
        </Card>
      ) : load ? (
        <Card className="min-[1080px]:col-span-2">
          <CardHead title="Today’s workload" actions={<LinkButton onClick={() => navigate({ to: '/team', search: { tab: 'load' } })}>See each person →</LinkButton>} />
          {load.lines.length ? (
            <MatrixTable label="Today’s workload" className="tf-table--num">
                <thead>
                  <tr>
                    <Th className="tf-table__no">S.No.</Th>
                    <Th className="pl-6">Department</Th>
                    <Th>Available Staff</Th>
                    <Th>Assigned Work</Th>
                    <Th>Can Take More</Th>
                  </tr>
                </thead>
                <tbody>
                  {load.lines.map((l, n) => (
                    <tr key={l.dept}>
                      <td className="tf-table__no">{n + 1}</td>
                      <td className="pl-6">{l.dept}</td>
                      <td>{l.avail ?? l.sub}</td>
                      <td>{l.given ?? ''}</td>
                      <td className="font-semibold whitespace-nowrap">{l.room}</td>
                    </tr>
                  ))}
                </tbody>
            </MatrixTable>
          ) : null}
          {load.note ? (
            <CardBody>
              <Note>{load.note}</Note>
            </CardBody>
          ) : null}
        </Card>
      ) : null}
    </div>
  )
}
