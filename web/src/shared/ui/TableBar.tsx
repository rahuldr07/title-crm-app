import { cn } from '@/shared/lib/cn'
import { inBar } from './style'
import { LinkButton, Pill } from './Button'
import { isDate, iso, parseIso } from '@/shared/lib/format'
import { Input, Select } from './Controls'
import { DatePicker, type Zone } from './DatePicker'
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
import { setDensity, useTablePrefs } from './tablePrefs'

export interface Pill {
  key: string
  label: string
  count?: number
  urgent?: boolean
}

export interface SelectFilter {
  label: string
  value: string
  options: [string, string][]
  onChange: (v: string) => void
}

export interface DateFilter {
  label: string
  zone: Zone
  value: string
  onChange: (v: string) => void
}

interface ColumnChoice {
  id: string
  label: string
  shown: boolean
  toggle: (shown: boolean) => void
}

interface TableBarProps {
  pills: Pill[] | undefined
  active: string
  onPill: (key: string) => void
  filters: SelectFilter[] | undefined
  dateFilter: DateFilter | undefined
  search: string | undefined
  query: string
  onQuery: (q: string) => void
  wideFilters: boolean | undefined
  shown: number
  of: number
  noun: string
  columns: ColumnChoice[]
}

function ViewMenu({ columns }: { columns: ColumnChoice[] }) {
  const { density } = useTablePrefs()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <LinkButton label="View: density and columns" className="-my-0.5 ml-auto gap-1 font-semibold text-brand">
          View
          <svg width="10" height="7" viewBox="0 0 10 7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="m1 1 4 4 4-4" />
          </svg>
        </LinkButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Density</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={density} onValueChange={(v) => setDensity(v === 'compact' ? 'compact' : 'comfortable')}>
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

export function TableBar({
  pills,
  active,
  onPill,
  filters,
  dateFilter,
  search,
  query,
  onQuery,
  wideFilters,
  shown,
  of,
  noun,
  columns,
}: TableBarProps) {
  const searchBox = search ? (
    <Input
      label={search}
      className={cn(inBar, wideFilters && 'fsearch')}
      placeholder={search}
      value={query}
      onChange={(e) => onQuery(e.target.value)}
    />
  ) : null

  return (
    <>
      <div className={`fbar${wideFilters ? ' wide' : ''}`}>
        {(pills ?? []).map((p) => (
          <Pill key={p.key} urgent={!!p.urgent} on={p.key === active} count={p.count ?? null} onClick={() => onPill(p.key)}>
            {p.label}
          </Pill>
        ))}
        {wideFilters && searchBox ? searchBox : null}
        <div className="sp">
          {(filters ?? []).map((f) => (
            <Select key={f.label} className={inBar} label={f.label} value={f.value} options={f.options} onChange={f.onChange} />
          ))}
          {dateFilter ? (
            <DatePicker
              bar
              label={dateFilter.label}
              zone={dateFilter.zone}
              className="w-[170px]"
              value={dateFilter.value === 'all' ? null : parseIso(dateFilter.value)}
              onChange={(d) => {
                if (!d || isDate(d)) dateFilter.onChange(d ? iso(d) : 'all')
              }}
            />
          ) : null}
          {!wideFilters && searchBox ? searchBox : null}
        </div>
      </div>
      <p className="cnt">
        <span>ⓘ</span> Showing <b>{shown}</b> of <b>{of}</b> {noun}
        <ViewMenu columns={columns} />
      </p>
    </>
  )
}
