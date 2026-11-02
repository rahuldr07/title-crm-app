import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import { statusGlyph } from '@/domain/orders/statusGlyph'
import { FLOW, WAITING, type StageCount } from '@/domain/orders/stageCounts'
import { cn } from '@/shared/lib/cn'
import { Btn, LinkButton } from './Button'
import { StatusMark } from './Chip'
import { Input } from './Controls'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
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

export function ColumnMenu({ columns }: { columns: ColumnChoice[] }) {
  if (!columns.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <LinkButton label="Choose columns" className="gap-1 font-semibold text-brand">
          Columns
          <svg width="10" height="7" viewBox="0 0 10 7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="m1 1 4 4 4-4" />
          </svg>
        </LinkButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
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
  const by = (code: string) => counts.find((c) => c.code === code) ?? { code, n: 0, late: 0 }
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
  const waitOn = WAITING.filter((c) => by(c).n || chosen.includes(c))
  const waitOff = WAITING.filter((c) => !waitOn.includes(c))
  return (
    <>
      <div className="tf-pipe" role="group" aria-label="Filter by stage">
        <div className="tf-pipe__group">
          <span className="tf-pipe__label">In production</span>
          <div className="tf-pipe__row">
            {FLOW.map((c, i) => (
              <Fragment key={c}>
                {i ? (
                  <span className="tf-pipe__arrow" aria-hidden="true">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m6 3 5 5-5 5" />
                    </svg>
                  </span>
                ) : null}
                {tile(by(c))}
              </Fragment>
            ))}
          </div>
        </div>
        <div className="tf-pipe__group">
          <span className="tf-pipe__label">Waiting</span>
          <div className="tf-pipe__row">
            {waitOn.map((c) => tile(by(c)))}
            {waitOff.length ? (
              <span className="tf-pipe__rest">{waitOff.map((c) => statusName(c, statuses)).join(', ')}: none</span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="tf-pipe-share" aria-hidden="true">
        {[...FLOW, ...WAITING]
          .filter((c) => by(c).n)
          .map((c) => (
            <i
              key={c}
              style={{ '--c': statusColour(c, statuses), flex: by(c).n } as CSSProperties}
              title={`${statusName(c, statuses)} ${by(c).n}`}
            />
          ))}
      </div>
    </>
  )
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
  return (
    <div className={cn('mb-3 grid gap-3', className)}>
      {pipeline}
      {search || facets ? (
      <div className="tf-filterbar" {...(label ? { role: 'group', 'aria-label': label } : {})}>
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
        {facets}
      </div>
      ) : null}
      {summary || onClear ? (
        <div className="tf-filterbar__summary" aria-live="polite">
          <span>{summary}</span>
          {onClear ? <LinkButton onClick={onClear}>Clear all</LinkButton> : null}
          {onClear && onSave ? (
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
