import { useId, type ReactNode } from 'react'
import type { WireTier } from '@/domain/assignment/giveOut.api'
import { loadText } from '@/domain/assignment/loadRows'
import { useCappedList } from '@/shared/hooks/useCappedList'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from './Anchor'
import { BarRow } from './Bar'
import { Branch } from './Branch'
import { Chip } from './Chip'
import { Button } from './primitives/button'
import { Popover, PopoverContent, PopoverTrigger } from './primitives/popover'
import { ShowAll } from './ShowAll'

export interface TreeStage {
  key: string
  number: string
  client: string
  product: string
  tier: WireTier
  deptKey: string
  dept: string
  deptOrder: number
  personId: string
  when: ReactNode
  reason: string | null
}

export interface TreePerson {
  id: string
  name: string
  level: string | null
  load: number
  target: number | null
  adds?: number
}

const TIER: Record<WireTier, [string, 'd' | 'r' | 'n']> = { rush: ['Rush', 'd'], priority: ['Priority', 'r'], standard: ['Standard', 'n'] }

export function TierChip({ tier }: { tier: WireTier }) {
  const [label, kind] = TIER[tier]
  return <Chip kind={kind}>{label}</Chip>
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const rushOf = (rows: readonly TreeStage[]) => rows.filter((r) => r.tier === 'rush').length

const isOpen = (key: string, toggled: ReadonlySet<string>, people: boolean) => (key.startsWith('d:') || people) !== toggled.has(key)

function Reason({ text, number }: { text: string; number: string }) {
  return (
    <span className="flex min-w-0 basis-full items-baseline gap-2">
      <span className="truncate">{text}</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="link" aria-label={`Why ${number}`}>
            Why
          </Button>
        </PopoverTrigger>
        <PopoverContent className="max-w-96 p-3 text-13">{text}</PopoverContent>
      </Popover>
    </span>
  )
}

function OrderRow({ row, plain }: { row: TreeStage; plain: boolean }) {
  const navigate = useGo()
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1 text-13">
      {plain ? (
        <b className="font-semibold tabular-nums">{row.number}</b>
      ) : (
        <Anchor href={`/orders/${row.number}`} go={() => navigate({ to: '/orders/$orderId', params: { orderId: row.number } })} className="font-semibold text-primary underline tabular-nums">
          {row.number}
        </Anchor>
      )}
      <span>
        {row.client} · {row.product}
      </span>
      <TierChip tier={row.tier} />
      {row.when}
      {row.reason ? plain ? <span className="basis-full">{row.reason}</span> : <Reason text={row.reason} number={row.number} /> : null}
    </li>
  )
}

function PersonBranch({ id, person, rows, open, onToggle, plain }: { id: string; person: TreePerson; rows: readonly TreeStage[]; open: boolean; onToggle: () => void; plain: boolean }) {
  const list = useCappedList(rows, { cap: 10, keyOf: (r) => r.key })
  const adds = person.adds ?? 0
  const total = person.load + adds
  const over = person.target !== null && total > person.target
  const rush = rushOf(rows)
  return (
    <Branch
      id={id}
      level={4}
      title={person.name}
      open={open}
      onToggle={onToggle}
      meta={
        <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          {person.target ? (
            <div className="min-w-56 flex-1">
              <BarRow cols="minmax(4rem, auto) minmax(6rem, 1fr) auto" label={person.level ?? ''} value={total} max={person.target} tone={over ? 'bad' : undefined} split={{ carried: person.load, added: adds }} right={loadText(total, person.target)} />
            </div>
          ) : (
            <span className="text-13">{[person.level, plural(total, 'stage')].filter(Boolean).join(' · ')}</span>
          )}
          {adds ? <span className="text-13">{plural(adds, 'more stage')}</span> : null}
          {over ? <Chip kind="d">Over target</Chip> : null}
          {rush ? <span className="text-13">{rush} rush</span> : null}
        </div>
      }
    >
      {list.shown.map((r) => (
        <OrderRow key={r.key} row={r} plain={plain} />
      ))}
      {list.hidden ? (
        <li>
          <ShowAll list={list} noun="stages" />
        </li>
      ) : null}
    </Branch>
  )
}

export function AssignTree({ label, stages, people, first, last, toggled, onToggle, plain = false, peopleOpen = false }: { label: string; stages: readonly TreeStage[]; people: ReadonlyMap<string, TreePerson>; first?: ReactNode; last?: ReactNode; toggled: ReadonlySet<string>; onToggle: (key: string) => void; plain?: boolean; peopleOpen?: boolean }) {
  const depts = [...new Map(stages.map((s) => [s.deptKey, s])).values()].sort((a, b) => a.deptOrder - b.deptOrder)
  const base = useId()
  const fullness = (p: TreePerson | undefined) => (p?.target ? (p.load + (p.adds ?? 0)) / p.target : 0)
  return (
    <ul aria-label={label} className="grid gap-1">
      {first}
      {depts.map((d, i) => {
        const rows = stages.filter((s) => s.deptKey === d.deptKey)
        const ids = [...new Set(rows.map((r) => r.personId))].sort((a, b) => fullness(people.get(b)) - fullness(people.get(a)))
        const key = `d:${d.deptKey}`
        const rush = rushOf(rows)
        return (
          <Branch
            key={key}
            id={`${base}d${i}`}
            level={3}
            title={d.dept}
            open={isOpen(key, toggled, peopleOpen)}
            onToggle={() => onToggle(key)}
            meta={<span className="text-13 tabular-nums">{[plural(rows.length, 'stage'), plural(ids.length, 'person', 'people'), rush ? `${rush} rush` : ''].filter(Boolean).join(' · ')}</span>}
          >
            {ids.map((pid, j) => {
              const person = people.get(pid)
              const pkey = `p:${d.deptKey}:${pid}`
              return person ? <PersonBranch key={pkey} id={`${base}d${i}p${j}`} person={person} rows={rows.filter((r) => r.personId === pid)} open={isOpen(pkey, toggled, peopleOpen)} onToggle={() => onToggle(pkey)} plain={plain} /> : null
            })}
          </Branch>
        )
      })}
      {last}
    </ul>
  )
}
