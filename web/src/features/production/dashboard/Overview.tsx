import type { ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import type { Celebration } from '@/domain/people/celebrations'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { Empty } from '@/shared/ui/Banner'
import { BarList, type BarListRow } from '@/shared/ui/BarCharts'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { PageHead } from '@/shared/ui/PageHead'
import { TeamWishes } from '@/shared/ui/Wishes'
import type { Need, WorkLine } from './dashboard'

export function OverviewHead({ sub, mayCreate }: { sub: string; mayCreate: boolean }) {
  const navigate = useGo()
  const { me } = useSession()
  const reference = useVariant() === 'reference'
  if (reference) {
    return (
      <PageHead
        title="Overview"
        sub={sub}
        actions={mayCreate ? (
          <Btn variant="primary" onClick={() => navigate({ to: '/orders/new' })}>
            ＋ New order
          </Btn>
        ) : undefined}
      />
    )
  }
  return <PageHead greet={`Hello, ${me.n.split(' ')[0]}`} title="Overview" sub={sub} actions={mayCreate ? <Btn onClick={() => navigate({ to: '/orders/new' })}>+ New order</Btn> : undefined} />
}

function ReferenceNeeds({ needs }: { needs: readonly Need[] }) {
  const navigate = useGo()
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

type Load = { lines: readonly WorkLine[]; note?: string }

function ReferenceWorkCards({ needs, stages, waiting, load }: { needs: readonly Need[]; stages: BarListRow[]; waiting: string; load: Load | null }) {
  const navigate = useGo()
  return (
    <div className="mt-(--stack) grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 min-[1080px]:grid-cols-2">
      <ReferenceNeeds needs={needs} />
      <BarCard
        title="Open orders by stage"
        link="Open the board →"
        onLink={() => navigate({ to: '/orders', search: { view: 'board' } })}
        label="Open orders by stage, as the board counts them"
        rows={stages}
        max={Math.max(0, ...stages.map((r) => Number(r.value) || 0))}
        note={waiting}
      />
      {load ? (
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
                      <td>{l.staff}</td>
                      <td>{l.work}</td>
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

function Needs({ needs }: { needs: readonly Need[] }) {
  const navigate = useGo()
  return (
    <Card>
      <CardHead title="Needs your attention" />
      {needs.length ? (
        <List bare>
          {needs.map((r) => (
            <ListItem
              key={r.key}
              icon={<span className="grid size-9 place-items-center rounded-(--radius-ctl) bg-(--hue-blue-soft) font-medium text-primary tabular-nums">{r.n}</span>}
              title={r.title.charAt(0).toUpperCase() + r.title.slice(1)}
              detail={r.detail}
              right={<span className="text-13 font-semibold whitespace-nowrap text-primary">{r.go} ›</span>}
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

export function WorkCards({ needs, stages, waiting, load }: { needs: readonly Need[]; stages: BarListRow[]; waiting: string; load: Load | null }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  if (reference) return <ReferenceWorkCards needs={needs} stages={stages} waiting={waiting} load={load} />
  return (
    <>
      <div className="mt-(--stack) grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1080px]:grid-cols-2">
        <Needs needs={needs} />
        <Card>
          <CardHead title="Open orders by stage" actions={<LinkButton onClick={() => navigate({ to: '/orders', search: { view: 'board' } })}>Open the board</LinkButton>} />
          <CardBody>
            {stages.length ? <BarList label="Open orders by stage, as the board counts them" rows={stages} max={Math.max(0, ...stages.map((r) => Number(r.value) || 0))} /> : null}
            <Note top={stages.length ? 16 : 0}>{waiting}</Note>
          </CardBody>
        </Card>
      </div>
      {load ? <Workload load={load} /> : null}
    </>
  )
}

const COLS = ['S.No.', 'Department', 'Available staff', 'Assigned work', 'Can take more']

function Workload({ load }: { load: Load }) {
  const navigate = useGo()
  return (
    <div className="mt-(--stack)">
      <Card>
        <CardHead title="Today’s workload" actions={<LinkButton onClick={() => navigate({ to: '/team', search: { tab: 'load' } })}>See each person</LinkButton>} />
        {load.lines.length ? (
          <>
            <div className="max-[639.98px]:hidden">
              <MatrixTable plain label="Today’s workload by department">
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <Th key={c}>{c}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {load.lines.map((l, i) => (
                    <tr key={l.dept}>
                      <td>{i + 1}</td>
                      <Th scope="row" className="bg-transparent font-normal">{l.dept}</Th>
                      <td>{l.staff}</td>
                      <td>{l.work}</td>
                      <td className="font-semibold">{l.room}</td>
                    </tr>
                  ))}
                </tbody>
              </MatrixTable>
            </div>
            <div className="min-[640px]:hidden">
              <List bare>
                {load.lines.map((l) => (
                  <ListItem key={l.dept} title={l.dept} detail={`${l.staff} available · ${l.work} assigned`} right={<span className="text-13 font-semibold whitespace-nowrap">{l.room}</span>} />
                ))}
              </List>
            </div>
          </>
        ) : null}
        {load.note ? (
          <CardBody>
            <Note>{load.note}</Note>
          </CardBody>
        ) : null}
      </Card>
    </div>
  )
}

export function Anniversaries({ wishes, title }: { wishes: Celebration[]; title: string }) {
  return wishes.length ? (
    <div className="mt-(--stack)">
      <TeamWishes celebrations={wishes} title={title} />
    </div>
  ) : null
}
