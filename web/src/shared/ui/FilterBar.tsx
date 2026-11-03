import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import { statusGlyph } from '@/domain/orders/statusGlyph'
import type { StageCount } from '@/domain/orders/stageCounts'
import { cn } from '@/shared/lib/cn'
import { Btn, LinkButton } from './Button'
import { setDensity, useTablePrefs, type Density } from './tablePrefs'
import { StatusMark } from './Chip'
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

export interface Search {
  label: string
  value: string
  onChange: (value: string) => void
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
}: {
  counts: StageCount[]
  chosen: string[]
  onToggle: (code: string) => void
}) {
  const statuses = useStatuses()
  const map = Object.fromEntries(statuses)
  const tile = ({ code, n, late }: StageCount) => {
    const on = chosen.includes(code)
    const off = n === 0 && !on
    const name = statusName(code, statuses)
    return (
      <button
        key={code}
        type="button"
        className="tf-stage"
        style={{ '--c': statusColour(code, statuses) } as CSSProperties}
        aria-pressed={on}
        {...(off ? { 'aria-disabled': true, title: `Nothing in ${name} right now` } : {})}
        onClick={() => {
          if (!off) onToggle(code)
        }}
      >
        <span className="tf-stage__glyph" aria-hidden="true">
          <StatusMark g={statusGlyph(code, map)} />
        </span>
        <span className="tf-stage__count">{n}</span>
        <span className="tf-stage__name">
          {name}
          {late ? <span className="tf-stage__flag">{late} late</span> : null}
        </span>
      </button>
    )
  }
  const flow = counts.filter((c) => !c.wait)
  const waiting = counts.filter((c) => c.wait)
  const waitOn = waiting.filter((c) => c.n || chosen.includes(c.code))
  const waitOff = waiting.filter((c) => !waitOn.includes(c))
  const [empty, setEmpty] = useState(false)
  return (
    <>
      <div className="tf-pipe" role="group" aria-label="Filter by stage">
        <div className="tf-pipe__group">
          <span className="tf-pipe__label">In production</span>
          <div className="tf-pipe__row">
            {flow.map((c, i) => (
              <Fragment key={c.code}>
                {i ? (
                  <span className="tf-pipe__arrow" aria-hidden="true">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m6 3 5 5-5 5" />
                    </svg>
                  </span>
                ) : null}
                {tile(c)}
              </Fragment>
            ))}
          </div>
        </div>
        <div className="tf-pipe__group">
          <span className="tf-pipe__label">Waiting</span>
          <div className="tf-pipe__row">
            {waitOn.map(tile)}
            {empty ? waitOff.map(tile) : null}
            {waitOff.length ? (
              <button
                type="button"
                className="tf-stage tf-stage--more"
                aria-expanded={empty}
                title={empty ? undefined : `Nothing in ${waitOff.map((c) => statusName(c.code, statuses)).join(', ')}`}
                onClick={() => setEmpty(!empty)}
              >
                {empty ? 'Hide empty' : `+${waitOff.length} empty`}
              </button>
            ) : null}
          </div>
        </div>
      </div>
      <div className="tf-pipe-share" aria-hidden="true">
        {counts
          .filter((c) => c.n)
          .map((c) => (
            <i
              key={c.code}
              style={{ '--c': statusColour(c.code, statuses), flex: c.n } as CSSProperties}
              title={`${statusName(c.code, statuses)} ${c.n}`}
            />
          ))}
      </div>
    </>
  )
}

const TUCKED = '.tf-facet, [data-facet]'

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
}) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const clearing = useRef(false)
  const [tuck, setTuck] = useState({ count: 0, set: 0 })
  useLayoutEffect(() => {
    const all = [...(box.current?.querySelectorAll(TUCKED) ?? [])]
    const next = { count: all.length, set: all.filter((el) => el.hasAttribute('data-on')).length }
    if (next.count !== tuck.count || next.set !== tuck.set) setTuck(next)
    if (next.set < tuck.set && next.count >= 3 && !open && !clearing.current) setOpen(true)
    if (next.set !== tuck.set) clearing.current = false
  }, [facets, tuck.count, tuck.set, open])
  const tucked = tuck.count >= 3
  return (
    <div className={cn('mb-3 grid gap-3', className)}>
      {pipeline}
      {search || facets ? (
      <div ref={box} className="tf-filterbar" {...(label ? { role: 'group', 'aria-label': label } : {})}>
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
            onChange={(e) => search.onChange(e.target.value)}
          />
        ) : null}
        {tucked ? (
          <Btn variant="outline" className="tf-filterbar__more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide filters' : `+ Filter${tuck.set ? ` · ${tuck.set}` : ''}`}
          </Btn>
        ) : null}
        <div className="tf-filterbar__facets" data-tucked={tucked && !open ? '' : undefined}>
          {facets}
        </div>
      </div>
      ) : null}
      {summary || onClear ? (
        <div className="tf-filterbar__summary" aria-live="polite">
          <span>{summary}</span>
          {onClear ? (
            <LinkButton
              onClick={() => {
                clearing.current = true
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
