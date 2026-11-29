import type { ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { Empty } from '@/shared/ui/Banner'
import { BarList, type BarListRow } from '@/shared/ui/BarCharts'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import type { Need } from './dashboard'

export function OverviewHead({ sub, mayCreate }: { sub: string; mayCreate: boolean }) {
  const navigate = useGo()
  const { me } = useSession()
  return <PageHead greet={`Hello, ${me.n.split(' ')[0]}`} title="Overview" sub={sub} actions={mayCreate ? <Btn onClick={() => navigate({ to: '/orders/new' })}>New order</Btn> : undefined} />
}

export function Needs({ needs }: { needs: readonly Need[] }) {
  const navigate = useGo()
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

export function WorkCards({ stages, waiting, load }: { stages: BarListRow[]; waiting: string; load: { lines: readonly { dept: string; room: string; sub: string }[]; note?: string } | null }) {
  const navigate = useGo()
  return (
    <div className="mt-(--stack) grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 min-[1080px]:grid-cols-2">
      <BarCard
        title="Where the open orders are"
        link="Open the board"
        onLink={() => navigate({ to: '/orders', search: { view: 'board' } })}
        label="Open orders by stage, as the board counts them"
        rows={stages}
        max={Math.max(0, ...stages.map((r) => Number(r.value) || 0))}
        note={waiting}
      />
      {load ? (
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
      ) : null}
    </div>
  )
}
