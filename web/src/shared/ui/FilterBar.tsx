import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import type { StageCount } from '@/domain/orders/stageCounts'
import { cn } from '@/shared/lib/cn'
import { hueOf } from '@/shared/lib/hue'
import { Btn, IconButton, LinkButton } from './Button'
import { Button } from './primitives/button'
import { Input } from './Input'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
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

export function ViewMenu({ columns, size, onSize }: { columns: ColumnChoice[]; size?: number; onSize?: (n: 25 | 50 | 100) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton size="icon" label="View options">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <rect x="2" y="3" width="12" height="10" rx="1.5" />
            <path d="M6 3v10M10 3v10" />
          </svg>
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {size && onSize ? (
          <>
            <DropdownMenuLabel>Rows per page</DropdownMenuLabel>
            {([25, 50, 100] as const).map((n) => (
              <DropdownMenuCheckboxItem key={n} checked={size === n} onCheckedChange={() => onSize(n)}>
                {n}
              </DropdownMenuCheckboxItem>
            ))}
          </>
        ) : null}
        {columns.length ? <DropdownMenuLabel>Columns</DropdownMenuLabel> : null}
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
        data-hue={hueOf(statusColour(code, statuses)) ?? undefined}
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
                {late ? <span className="font-semibold text-danger-text"> · {late} late</span> : null}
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
  clearLabel = 'Clear all',
  onSave,
  view,
  views,
  compact,
  more,
  mode = 'tucked',
  tags,
  sort,
  panel,
  panelSet = 0,
}: {
  label?: string
  className?: string
  pipeline?: ReactNode
  search?: Search | undefined
  facets?: ReactNode
  summary?: ReactNode
  onClear?: (() => void) | undefined
  clearLabel?: string
  onSave?: () => void
  view?: ReactNode
  views?: ReactNode
  compact?: boolean | undefined
  more?: ReactNode
  mode?: 'tucked' | 'chips'
  tags?: FilterTag[] | undefined
  sort?: ReactNode
  panel?: ReactNode
  panelSet?: number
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
  const bar = !!(search || facets || pipeline || views || panel)
  const filters = !!(compact && (pipeline || facets))
  return (
    <div className={cn('mb-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3', className)}>
      {bar ? (
      <div ref={box} className="tf-filterbar" data-compact={compact ? '' : undefined} data-panel={panel ? '' : undefined} data-shown={shown ? '' : undefined} {...(label ? { role: 'group', 'aria-label': label } : {})}>
        {views ? <div className="tf-filterbar__views">{views}</div> : null}
        {search || filters || tucked || sort || view || more || panel ? (
        <div className="tf-filterbar__find">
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
          {panel ? (
            <Popover>
              <PopoverTrigger asChild>
                <Btn variant="outline">{`Filters${panelSet ? ` · ${panelSet}` : ''}`}</Btn>
              </PopoverTrigger>
              <PopoverPanel aria-label="Filters" className="flex max-w-[min(32rem,calc(100vw-2rem))] flex-wrap gap-2">
                {panel}
              </PopoverPanel>
            </Popover>
          ) : null}
          {filters ? (
            <Btn variant="outline" className="min-[640px]:hidden" aria-expanded={shown} onClick={() => setShown(!shown)}>
              {shown ? 'Hide filters' : `Filters${tuck.set ? ` · ${tuck.set}` : ''}`}
            </Btn>
          ) : null}
          {tucked ? (
            <Button variant="pill" className="tf-chip--add tf-filterbar__more" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Hide filters' : `+ Filter${tuck.set ? ` · ${tuck.set}` : ''}`}
            </Button>
          ) : null}
          {sort ? <span className="tf-filterbar__sort">{sort}</span> : null}
          {view}
          {more ? <span className="min-[640px]:hidden">{more}</span> : null}
        </div>
        ) : null}
        {pipeline || facets ? (
        <div className="tf-filterbar__row" data-empty={!pipeline && tucked && !open && !tuck.set ? '' : undefined}>
          {pipeline ? <span className="tf-filterbar__pipe">{pipeline}</span> : null}
          <div className="tf-filterbar__facets" data-tucked={tucked && !open ? '' : undefined}>
            {facets}
          </div>
        </div>
        ) : null}
      </div>
      ) : null}
      {summary || onClear || tags?.length || (view && !bar) ? (
        <div ref={tagRow} className="tf-filterbar__summary" aria-live="polite">
          {summary ? <span>{summary}</span> : null}
          {tags?.map((t, i) => (
            <span key={t.key} className="tf-chip tf-chip--set">
              {t.label}
              <button
                type="button"
                className="tf-chip__x"
                data-tag=""
                aria-label={`Remove ${t.label}`}
                onClick={() => {
                  refocus.current = i
                  t.onRemove()
                }}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                  <path d="m4 4 8 8M12 4l-8 8" />
                </svg>
              </button>
            </span>
          ))}
          {onClear ? (
            <LinkButton
              onClick={() => {
                clearing.current = true
                if (tags?.length) refocus.current = tags.length
                setOpen(false)
                onClear()
              }}
            >
              {clearLabel}
            </LinkButton>
          ) : null}
          {onSave ? (
            <Btn variant="ghost" size="sm" onClick={onSave}>
              Save as view
            </Btn>
          ) : null}
          {view && !bar ? <span className="ml-auto">{view}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
