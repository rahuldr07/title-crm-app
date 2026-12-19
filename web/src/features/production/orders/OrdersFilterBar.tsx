import { useMemo, useRef, useState, type ReactNode } from 'react'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { DUE_OPTIONS, FACETS, filtersSet, type Facet, type Filters } from '@/domain/orders/ordersFilter'
import { FACET_KEY, type OrderCounts } from '@/domain/orders/ordersQuery'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Input } from '@/shared/ui/Input'
import { FilterBar, type FilterTag } from '@/shared/ui/FilterBar'
import { dropView, saveView } from '@/shared/ui/tablePrefs'
import { useUi } from '@/shared/ui/UiProvider'
import { SIGNALS } from './orderRows'
import { SORTS, joinList, savedSearch } from './ordersView'
import type { OrdersView } from './ordersSearch'

const OUT: readonly Facet[] = ['stage', 'due', 'with', 'client']
const MORE: readonly Facet[] = ['signal', 'product', 'tier', 'county', 'state']
const TITLE: Record<Facet, string> = { stage: 'Stage', due: 'Due', with: 'With', client: 'Client', product: 'Product', tier: 'Tier', county: 'County', state: 'State', signal: 'Signals' }
const TIERS: Record<string, string> = { standard: 'Standard', priority: 'Priority', rush: 'Rush' }

function SaveViewForm({ taken, onSave, onCancel }: { taken: readonly string[]; onSave: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const clash = taken.includes(name.trim())
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave(name.trim())
      }}
    >
      <Input label="Name of the view" placeholder="Late for MGR" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
      {clash ? <p className="m-0 text-13 text-warning-text">You have a view named “{name.trim()}”; saving replaces it.</p> : null}
      <div className="flex justify-end gap-2">
        <Btn variant="ghost" onClick={onCancel}>
          Not now
        </Btn>
        <Btn submit disabled={!name.trim()} why="Name the view first.">
          {clash ? 'Replace the view' : 'Save the view'}
        </Btn>
      </div>
    </form>
  )
}

const NONE: OrderCounts = { view: {}, stage: {}, due: {}, with: {}, client: {}, product: {}, tier: {}, county: {}, state: {}, signal: {} }

export function OrdersFilterBar({
  counts: given,
  filters,
  view,
  home,
  viewerId,
  nameOf,
  shown,
  total,
  query,
  onQuery,
  setView,
  onClear,
  counted,
  noun,
  menu,
  lead,
  views,
  saved,
  active,
}: {
  counts: OrderCounts | null
  filters: Filters
  view: OrdersView
  home: string
  viewerId: string
  nameOf: (id: string) => string
  shown: number
  total: number
  query: string
  onQuery: (q: string) => void
  setView: (patch: OrdersView) => void
  onClear: () => void
  counted: boolean
  noun: string
  menu?: ReactNode
  lead?: ReactNode
  views?: ReactNode
  saved: readonly string[]
  active: string | undefined
}) {
  const statuses = useStatuses()
  const { openModal, closeModal, toast } = useUi()
  const searchRef = useRef<HTMLInputElement | null>(null)
  useShortcuts(useMemo(() => ({ '/': () => searchRef.current?.focus() }), []))
  const counts = given ?? NONE
  const chosen = (f: Facet): string[] => [...(filters[f] ?? [])]
  const set = (f: Facet, values: readonly string[]) => setView({ [FACET_KEY[f]]: joinList(values) })
  const label = (f: Facet, v: string): string => {
    if (f === 'stage') return statusName(v, statuses)
    if (f === 'due') return DUE_OPTIONS.find(([k]) => k === v)?.[1] ?? v
    if (f === 'with') return v === 'me' ? 'Me' : v === 'nobody' ? 'Nobody yet' : nameOf(v)
    if (f === 'signal') return SIGNALS.find(([k]) => k === v)?.[1] ?? v
    if (f === 'tier') return TIERS[v] ?? v
    return v
  }
  const keysOf = (f: Facet): string[] => {
    const have = Object.keys(counts[f])
    if (f === 'due') return DUE_OPTIONS.map(([k]) => k)
    if (f === 'with') {
      const people = [...new Set([...have.filter((k) => k !== viewerId), ...chosen(f)])].filter((k) => k !== 'me' && k !== 'nobody')
      return ['me', 'nobody', ...people.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))]
    }
    if (f === 'signal') return SIGNALS.map(([k]) => k)
    if (f === 'stage') return statuses.map(([k]) => k).filter((k) => k in counts.stage || chosen(f).includes(k))
    return [...new Set([...have, ...chosen(f)])].sort((a, b) => label(f, a).localeCompare(label(f, b)))
  }
  const options = (f: Facet) => keysOf(f).map((v) => ({ v, label: label(f, v), meta: String(counts[f][v] ?? 0) }))
  const done = `Show ${shown} order${shown === 1 ? '' : 's'}`
  const more = MORE.flatMap((f) => keysOf(f).map((v) => ({ v: `${f}:${v}`, label: label(f, v), group: TITLE[f], meta: String(counts[f][v] ?? 0) })))
  const moreChosen = MORE.flatMap((f) => chosen(f).map((v) => `${f}:${v}`))
  const pickMore = (values: string[]) =>
    setView(Object.fromEntries(MORE.map((f) => [FACET_KEY[f], joinList(values.filter((x) => x.startsWith(`${f}:`)).map((x) => x.slice(f.length + 1)))])))
  const tags: FilterTag[] = FACETS.flatMap((f) =>
    chosen(f).map((v) => ({ key: `${f}:${v}`, label: `${TITLE[f]}: ${label(f, v)}`, onRemove: () => set(f, chosen(f).filter((x) => x !== v)) })),
  )
  const any = filtersSet(filters) > 0 || !!query.trim()
  const askName = () =>
    openModal({
      title: 'Save these filters as a view',
      size: 'sm',
      body: (
        <SaveViewForm
          taken={saved}
          onCancel={closeModal}
          onSave={(name) => {
            saveView(viewerId, name, savedSearch(view))
            closeModal()
            toast({ title: 'View saved', rec: name, text: 'It sits after your views at the top.' })
          }}
        />
      ),
    })
  return (
    <FilterBar
      views={lead ?? views}
      mode="chips"
      label="Filter the orders"
      search={{ label: 'Search order #, property, client or file #', value: query, onChange: onQuery, ref: searchRef }}
      panelSet={filtersSet(filters)}
      panel={
        <>
          {OUT.map((f) => (
            <Combobox key={f} facet multi search={f !== 'due'} label={TITLE[f]} done={done} options={options(f)} value={chosen(f)} onChange={(v) => set(f, v)} />
          ))}
          <Combobox facet multi search label="More filters" done={done} options={more} value={moreChosen} onChange={pickMore} />
        </>
      }
      sort={<Combobox label="Sort" options={SORTS} value={view.sort ?? home} onChange={(v) => setView({ sort: v === home ? '' : v, dir: '' })} />}
      tags={tags}
      summary={
        any && counted ? (
          <>
            <span className="font-semibold tabular-nums">{shown}</span> of <span className="font-semibold tabular-nums">{total}</span> {noun}
          </>
        ) : undefined
      }
      onClear={any && counted ? onClear : undefined}
      clearLabel="Clear filters"
      {...(any && !active ? { onSave: askName } : {})}
      view={
        <span className="inline-flex items-center gap-3">
          {any ? (
            <Btn variant="outline" onClick={onClear}>
              Reset all filters
            </Btn>
          ) : null}
          {active ? (
            <Btn
              variant="ghost"
              size="sm"
              onClick={() => {
                dropView(viewerId, active)
                toast({ title: 'View deleted', rec: active })
              }}
            >
              Delete this view
            </Btn>
          ) : null}
          {menu}
        </span>
      }
    />
  )
}
