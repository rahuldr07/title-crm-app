import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import type { StageCount } from '@/domain/orders/stageCounts'
import { cn } from '@/shared/lib/cn'
import { Btn, LinkButton } from './Button'
import { setDensity, useTablePrefs, type Density } from './tablePrefs'
import { Input } from './Controls'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './primitives/dropdown-menu'
import { Popover, PopoverPanel, PopoverTrigger } from './primitives/popover'
import { Chevron } from './primitives/select'

export interface Search {
  label: string
  value: string
  onChange: (value: string) => void
  ref?: RefObject<HTMLInputElement | null>
}

interface ColumnChoice {
  id: string
  label: string
  shown: boolean
  toggle: (shown: boolean) => void
}

export function ViewMenu({ columns, density }: { columns: ColumnChoice[]; density: Density }) {
  const prefs = useTablePrefs()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <LinkButton label="View: density and columns" className="gap-1 font-semibold text-primary">
          View
          <svg width="10" height="7" viewBox="0 0 10 7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="m1 1 4 4 4-4" />
          </svg>
        </LinkButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Density</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={prefs.density ?? density} onValueChange={(v) => setDensity(v === 'compact' ? 'compact' : 'comfortable')}>
          <DropdownMenuRadioItem value="comfortable">Comfortable</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="compact">Compact</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {columns.length ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            {columns.map((c) => (
              <DropdownMenuCheckboxItem
                key={c.id}
                checked={c.shown}
                onCheckedChange={(on) => c.toggle(on === true)}
                onSelect={(e) => e.preventDefault()}
              >
                {c.label}
              </DropdownMenuCheckboxItem>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function StagePipeline({
  counts,
  chosen,
  onToggle,
  onClear,
  hideEmpty,
}: {
  counts: StageCount[]
  chosen: string[]
  onToggle: (code: string) => void
  onClear: () => void
  hideEmpty?: boolean
}) {
  const statuses = useStatuses()
  const [open, setOpen] = useState(false)
  const [empty, setEmpty] = useState(false)
  const max = Math.max(1, ...counts.map((c) => c.n))
  const flow = counts.filter((c) => !c.wait)
  const waiting = counts.filter((c) => c.wait)
  const keep = (c: StageCount) => c.n || chosen.includes(c.code)
  const waitOn = waiting.filter(keep)
  const flowOn = hideEmpty ? flow.filter(keep) : flow
  const hidden = waiting.length - waitOn.length + flow.length - flowOn.length
  const late = counts.reduce((sum, c) => sum + c.late, 0)
  const row = ({ code, n, late }: StageCount) => {
    const on = chosen.includes(code)
    const off = n === 0 && !on
    const name = statusName(code, statuses)
    return (
      <button
        key={code}
        type="button"
        className="tf-srow"
        style={{ '--c': statusColour(code, statuses) } as CSSProperties}
        aria-pressed={on}
        aria-label={`${name}, ${n} ${n === 1 ? 'order' : 'orders'}${late ? `, ${late} late` : ''}`}
        data-zero={n ? undefined : ''}
        {...(off ? { 'aria-disabled': true, title: `Nothing in ${name} right now` } : {})}
        onClick={() => {
          if (!off) onToggle(code)
        }}
      >
        <span className="tf-check" aria-hidden="true" />
        <span className="tf-srow__dot" aria-hidden="true" />
        <span className="truncate">{name}</span>
        <span className="tf-srow__trk" aria-hidden="true">
          <i style={{ width: `${(n / max) * 100}%` }} />
        </span>
        <span className="tf-srow__n">{n}</span>
        <span>{late ? <span className="tf-badge tf-badge--danger">{late} late</span> : null}</span>
      </button>
    )
  }
  const toggle = hidden ? (
    <LinkButton className="text-xs" aria-expanded={empty} onClick={() => setEmpty(!empty)}>
      {empty ? 'Hide empty' : `Show empty (${hidden})`}
    </LinkButton>
  ) : null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="tf-stagebtn" data-on={chosen.length ? '' : undefined}>
          <span className="truncate">
            {chosen.length ? (
              `Stage: ${chosen.map((c) => statusName(c, statuses)).join(', ')}`
            ) : (
              <>
                Stage · {flow.reduce((sum, c) => sum + c.n, 0)} in production
                {late ? <span className="font-bold text-destructive-strong"> · {late} late</span> : null}
              </>
            )}
          </span>
          <Chevron className="tf-trigger__chev" />
        </button>
      </PopoverTrigger>
      <PopoverPanel className="tf-stagepop" aria-label="Stages">
        <div className="flex items-center justify-between gap-2 pr-2">
          <span className="tf-listbox__group">In production</span>
          {hideEmpty ? toggle : null}
        </div>
        {(empty ? flow : flowOn).map(row)}
        {empty || flowOn.length ? null : <p className="px-2 pb-2 text-13">Nothing in production.</p>}
        {hideEmpty && !empty && !waitOn.length ? null : (
          <>
            <div className="flex items-center justify-between gap-2 pr-2">
              <span className="tf-listbox__group">Waiting</span>
              {hideEmpty ? null : toggle}
            </div>
            {(empty ? waiting : waitOn).map(row)}
            {empty || waitOn.length ? null : <p className="px-2 pb-2 text-13">Nothing waiting.</p>}
          </>
        )}
        <div className="tf-pop__foot">
          <Btn
            variant="ghost"
            size="sm"
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
            aria-disabled={!chosen.length}
            onClick={() => {
              if (chosen.length) onClear()
            }}
          >
            Clear
          </Btn>
          <Btn size="sm" onClick={() => setOpen(false)}>
            Done
          </Btn>
        </div>
      </PopoverPanel>
    </Popover>
  )
}

const TUCKED = '.tf-facet, [data-facet]'

export interface FilterTag {
  key: string
  label: string
  onRemove: () => void
}

export function FilterBar({
  label,
  className,
  pipeline,
  search,
  facets,
  summary,
  onClear,
  onSave,
  view,
  views,
  compact,
  more,
  mode = 'tucked',
  tags,
  sort,
}: {
  label?: string
  className?: string
  pipeline?: ReactNode
  search?: Search | undefined
  facets?: ReactNode
  summary?: ReactNode
  onClear?: (() => void) | undefined
  onSave?: () => void
  view?: ReactNode
  views?: ReactNode
  compact?: boolean | undefined
  more?: ReactNode
  mode?: 'tucked' | 'chips'
  tags?: FilterTag[] | undefined
  sort?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const clearing = useRef(false)
  const [tuck, setTuck] = useState({ count: 0, set: 0 })
  useLayoutEffect(() => {
    const all = [...(box.current?.querySelectorAll(TUCKED) ?? [])]
    const next = { count: all.length, set: all.filter((el) => el.hasAttribute('data-on')).length }
    if (next.count !== tuck.count || next.set !== tuck.set) setTuck(next)
    if (next.set < tuck.set && next.count >= 3 && !open && !clearing.current) setOpen(true)
    if (next.set !== tuck.set) clearing.current = false
  }, [facets, tuck.count, tuck.set, open])
  const tucked = mode === 'tucked' && tuck.count >= 3
  const searchEl = useRef<HTMLInputElement | null>(null)
  const searchBox = search?.ref ?? searchEl
  const tagRow = useRef<HTMLDivElement>(null)
  const refocus = useRef<number | null>(null)
  const tagKeys = tags?.map((t) => t.key).join('\n') ?? ''
  useLayoutEffect(() => {
    const at = refocus.current
    if (at === null) return
    refocus.current = null
    const left = [...(tagRow.current?.querySelectorAll<HTMLElement>('[data-tag]') ?? [])]
    ;(left[Math.min(at, left.length - 1)] ?? searchBox.current)?.focus()
  }, [tagKeys, searchBox])
  return (
    <div className={cn('mb-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3', className)}>
      {search || facets || pipeline || views ? (
      <div ref={box} className="tf-filterbar" data-compact={compact ? '' : undefined} data-shown={shown ? '' : undefined} {...(label ? { role: 'group', 'aria-label': label } : {})}>
        {search ? (
          <Input
            type="search"
            label={search.label}
            placeholder={search.label}
            value={search.value}
            prefix={
              <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <circle cx="7" cy="7" r="4.5" />
                <path d="m10.5 10.5 3 3" />
              </svg>
            }
            ref={searchBox}
            onChange={(e) => search.onChange(e.target.value)}
          />
        ) : null}
        {compact && (pipeline || facets) ? (
          <Btn variant="outline" className="min-[640px]:hidden" aria-expanded={shown} onClick={() => setShown(!shown)}>
            {shown ? 'Hide filters' : `Filters${tuck.set ? ` · ${tuck.set}` : ''}`}
          </Btn>
        ) : null}
        {more ? <span className="min-[640px]:hidden">{more}</span> : null}
        {pipeline ? <span className="tf-filterbar__pipe">{pipeline}</span> : null}
        {tucked ? (
          <Btn variant="outline" className="tf-filterbar__more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide filters' : `+ Filter${tuck.set ? ` · ${tuck.set}` : ''}`}
          </Btn>
        ) : null}
        {views ? <div className="tf-filterbar__views">{views}</div> : null}
        <div className="tf-filterbar__facets" data-tucked={tucked && !open ? '' : undefined}>
          {facets}
          {sort ? <span className="min-[640px]:ml-auto">{sort}</span> : null}
        </div>
      </div>
      ) : null}
      {summary || onClear || tags?.length ? (
        <div ref={tagRow} className="tf-filterbar__summary" aria-live="polite">
          {tags?.map((t, i) => (
            <Btn
              key={t.key}
              variant="outline"
              size="sm"
              data-tag=""
              aria-label={`Remove ${t.label}`}
              onClick={() => {
                refocus.current = i
                t.onRemove()
              }}
            >
              {t.label}
              <span aria-hidden="true">×</span>
            </Btn>
          ))}
          <span>{summary}</span>
          {onClear ? (
            <LinkButton
              onClick={() => {
                clearing.current = true
                if (tags?.length) refocus.current = tags.length
                setOpen(false)
                onClear()
              }}
            >
              Clear all
            </LinkButton>
          ) : null}
          {onSave ? (
            <Btn variant="ghost" size="sm" onClick={onSave}>
              Save as view
            </Btn>
          ) : null}
          {view ? <span className="ml-auto">{view}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
