import { useSession } from '@/domain/auth/SessionProvider'
import type { Celebration } from '@/domain/people/celebrations'
import { useGo } from '@/shared/hooks/useGo'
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
  return <PageHead greet={`Hello, ${me.n.split(' ')[0]}`} title="Overview" sub={sub} actions={mayCreate ? <Btn onClick={() => navigate({ to: '/orders/new' })}>+ New order</Btn> : undefined} />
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
              title={r.title}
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

export function WorkCards({ needs, stages, waiting }: { needs: readonly Need[]; stages: BarListRow[]; waiting: string }) {
  const navigate = useGo()
  return (
    <div className="mt-(--stack) grid grid-cols-[minmax(0,1fr)] items-stretch gap-4 min-[1080px]:grid-cols-2">
      <Needs needs={needs} />
      <Card>
        <CardHead title="Open orders by stage" actions={<LinkButton onClick={() => navigate({ to: '/orders', search: { view: 'board' } })}>Open the board</LinkButton>} />
        <CardBody>
          {stages.length ? <BarList label="Open orders by stage, as the board counts them" rows={stages} max={Math.max(0, ...stages.map((r) => Number(r.value) || 0))} /> : null}
          <Note top={stages.length ? 16 : 0}>{waiting}</Note>
        </CardBody>
      </Card>
    </div>
  )
}

const COLS = ['S.No.', 'Department', 'Available staff', 'Assigned work', 'Can take more']

export function Workload({ load }: { load: { lines: readonly WorkLine[]; note?: string } }) {
  const navigate = useGo()
  return (
    <div className="mt-(--stack)">
      <Card>
        <CardHead title="Today’s workload" actions={<LinkButton onClick={() => navigate({ to: '/team', search: { tab: 'load' } })}>See each person</LinkButton>} />
        {load.lines.length ? (
          <>
            <div className="max-[639.98px]:hidden">
              <MatrixTable fit label="Today’s workload by department" className="[&_tbody_:is(th,td)]:bg-transparent [&_:is(th,td):first-child]:shadow-none">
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
                      <Th scope="row" className="font-normal">{l.dept}</Th>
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
