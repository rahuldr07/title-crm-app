import { useState } from 'react'
import type { ChipKind } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { deskSort, deskTone, deskWords, needsALook, stageSummary, type StageTile } from '@/domain/orders/desk'
import { etWall, stageLabel } from '@/domain/orders/orders.map'
import { dueMeta } from '@/domain/orders/orderState'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { useDesk } from '@/domain/orders/useDesk'
import { useGo } from '@/shared/hooks/useGo'
import { wallNow } from '@/shared/lib/clock'
import { fmtDT, spanText } from '@/shared/lib/format'
import { istClock } from '@/shared/lib/ist'
import { Btn } from './Button'
import { Card, CardHead } from './Card'
import { Chip } from './Chip'
import { CopyButton } from './CopyButton'
import { DataTable } from './DataTable'
import type { Cell } from './TableCells'
import { Kpi, Kpis } from './Kpi'
import { Zone } from './Zone'

const CHIP: Record<'ok' | 'warn' | 'bad', ChipKind> = { ok: 'v', warn: 'r', bad: 'd' }

const few = (names: string[]) => (names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', '))

export const personCell = (p: DeskPerson, names: ReadonlyMap<string, string>): Cell => ({
  v: <b>{p.name}</b>,
  s: p.department_ids.map((d) => names.get(d)).filter(Boolean).join(', ') || undefined,
  sort: p.name,
})

export function StageTiles({ tiles }: { tiles: StageTile[] }) {
  return (
    <div className="tf-panel__body border-b border-border">
      <Kpis>
        {tiles.map((t) => (
          <Kpi
            key={t.stage}
            title={t.label}
            value={t.working.length}
            tone={t.over ? 'bad' : undefined}
            detail={[t.working.length ? few(t.working) : 'Nobody on it', t.over ? `${t.over} past checkpoint` : '', t.idle ? `${t.idle} idle` : ''].filter(Boolean).join(' · ')}
          />
        ))}
      </Kpis>
    </div>
  )
}

export function WorkDesk({ othersOnly = false, title, summary }: { othersOnly?: boolean; title?: string; summary?: 'stages' }) {
  const { account } = useSession()
  const desk = useDesk()
  const navigate = useGo()
  const [pill, setPill] = useState('all')
  const now = wallNow()
  const people = deskSort((desk.data?.people ?? []).filter((p) => !othersOnly || p.account_id !== account?.account_id), now)
  if (othersOnly && !desk.isPending && people.length === 0) return null
  const names = new Map((desk.data?.departments ?? []).map((d) => [d.id, d.name]))
  const heading = title ?? `${[...new Set(people.flatMap((p) => p.department_ids.map((d) => names.get(d) ?? '')))].filter(Boolean).join(' · ') || 'Team'} desk`
  const look = people.filter((p) => needsALook(p, now)).length

  return (
    <Card>
      <CardHead
        title={heading}
        actions={
          othersOnly ? (
            <Btn size="sm" variant="outline" onClick={() => navigate({ to: '/team' })}>
              Open Team
            </Btn>
          ) : (
            <span className="text-13">Refreshes every minute · times in <Zone z="IST" /></span>
          )
        }
      />
      {summary === 'stages' && desk.data ? <StageTiles tiles={stageSummary(desk.data.people, desk.data.departments, now)} /> : null}
      <DataTable
        frame={false}
        noun="people"
        mobile="cards"
        min={860}
        loading={desk.isPending}
        activePill={pill}
        onPill={setPill}
        pills={[
          { key: 'all', label: 'All', count: people.length },
          { key: 'look', label: 'Needs a look', count: look, urgent: true },
        ]}
        cols={[
          { l: 'Person', w: 160, f: 0, card: 'primary' },
          { l: 'State', w: 190, f: 0, card: 'secondary' },
          { l: 'On order', card: 'secondary' },
          { l: 'Checkpoint', w: 190, f: 0, card: 'secondary' },
          { l: 'Last action', w: 170, f: 0, hideBelow: 'lg', card: 'hide' },
          { l: 'Today', w: 130, f: 0, card: 'secondary' },
        ]}
        rows={people.map((p) => {
          const tone = deskTone(p, now)
          const w = p.working
          const due = w?.checkpoint_at ? dueMeta(new Date(w.checkpoint_at), undefined, undefined, now) : null
          return {
            id: p.account_id,
            k: needsALook(p, now) ? ['look'] : [],
            search: [p.name, w?.number ?? '', w?.address ?? ''].join(' '),
            ...(w ? { onClick: () => navigate({ to: '/orders/$orderId', params: { orderId: w.number } }), label: `Open order ${w.number}` } : {}),
            c: [
              personCell(p, names),
              { raw: <Chip kind={tone ? CHIP[tone] : 'n'}>{tone === 'bad' ? 'Working · past checkpoint' : deskWords(p.state)}</Chip>, sort: p.state },
              w
                ? {
                    raw: (
                      <span className="grid gap-0.5">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                          {w.number}
                          <CopyButton value={w.number} what="order number" />
                          <span className="font-sans text-13">· {stageLabel(w.stage)}</span>
                        </span>
                        <span className="tf-cell-sub">{w.address}</span>
                        <span className="tf-cell-sub">
                          since {istClock(w.since)} · {spanText(now.getTime() - new Date(w.since).getTime())}
                        </span>
                      </span>
                    ),
                    sort: w.number,
                  }
                : { v: '—' },
              due && w?.checkpoint_at
                ? {
                    raw: (
                      <span className={`tf-due tf-due--${due.tone}`}>
                        <span className="tf-due__when">
                          {fmtDT(etWall(w.checkpoint_at))} <Zone z="ET" />
                        </span>
                        <span className="tf-due__rel">{due.rel}</span>
                      </span>
                    ),
                    sort: w.checkpoint_at,
                  }
                : { v: '—' },
              p.last_action_at ? { v: p.last_action ?? '', s: istClock(p.last_action_at), small: true, sort: p.last_action_at } : { v: 'Nothing yet today', small: true },
              { v: `${p.to_do} to do`, s: `${p.behind} behind · ${p.finished_today} done`, bad: p.behind > 0, sort: p.to_do },
            ],
          }
        })}
        emptyText={desk.isError ? 'The desk could not be read from the server. Reload to try again.' : 'Nobody to follow here yet.'}
      />
    </Card>
  )
}
