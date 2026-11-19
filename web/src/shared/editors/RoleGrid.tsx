import { Fragment, useState } from 'react'
import { LinkButton, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Checkbox } from '@/shared/ui/Controls'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Seg } from '@/shared/ui/Tabs'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { AREAS, PERMISSIONS, type Permission, type PermissionScope } from '@/domain/auth/registry'
import { SCOPES, type Grants } from '@/domain/auth/grants'
import {
  ACTIONS,
  MODULES,
  SCOPE_NAME,
  actPerms,
  cellState,
  choices,
  countHeld,
  heldScope,
  moduleCount,
  scopeShort,
  seePerms,
  setPerms,
  setSide,
  sideOf,
  type Action,
  type Module,
  type Row,
  type ScopeSide,
} from '@/domain/auth/modules'

type Prefs = Record<string, PermissionScope>

const SHORT: Record<PermissionScope, string> = { own: 'Own', department: 'Dept', company: 'All' }

const ICON: Record<string, string> = {
  production: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  sales: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  hr: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  money: 'M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10',
  admin: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 12h3M18 12h3M12 3v3M12 18v3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
}

const Glyph = ({ d, turn }: { d: string; turn?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={turn === undefined ? undefined : { transform: turn ? 'rotate(180deg)' : 'none', transition: 'transform var(--duration-base)' }}
  >
    <path d={d} />
  </svg>
)

function Tick({ label, state, disabled, onChange }: { label: string; state: 'on' | 'some' | 'off'; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <Checkbox
      label={label}
      checked={state === 'on'}
      disabled={disabled}
      ref={(el: HTMLInputElement | null) => {
        if (el) el.indeterminate = state === 'some'
      }}
      onChange={(e) => onChange(e.target.checked)}
    />
  )
}

const sensitive = (r: Row) => AREAS[r.area].sensitive

export function RoleGrid({ g, onChange, locked }: { g: Grants; onChange: (g: Grants) => void; locked: boolean }) {
  const phone = useMediaQuery('(max-width: 639px)')
  const [prefs, setPrefs] = useState<Prefs>({})
  const [more, setMore] = useState<string[]>([])
  const [open, setOpen] = useState<string[]>(() => {
    const held = MODULES.filter((m) => moduleCount(g, m)[0] > 0).map((m) => m.key)
    return held.length ? held : [MODULES[0]?.key ?? '']
  })

  const scopeOf = (r: Row, side: ScopeSide): PermissionScope =>
    heldScope(g, r, side) ?? prefs[`${r.area}:${side}`] ?? choices(r, side)[0] ?? 'company'

  const pickScope = (r: Row, sides: readonly ScopeSide[], sc: PermissionScope) => {
    setPrefs((p) => ({ ...p, ...Object.fromEntries(sides.map((x) => [`${r.area}:${x}`, sc])) }))
    onChange(sides.reduce((acc, x) => setSide(acc, r, x, sc), g))
  }

  const tickRow = (acc: Grants, r: Row, on: boolean): Grants =>
    ACTIONS.reduce((x, [a]) => {
      const ks = r.cells[a]
      return ks ? setPerms(x, ks, on ? scopeOf(r, sideOf(a)) : null) : x
    }, on ? acc : setPerms(acc, r.more, null))

  const tickModule = (m: Module, on: boolean) => onChange(m.rows.reduce((acc, r) => tickRow(acc, r, on), g))

  const scopeSeg = (r: Row, side: ScopeSide | 'both') => {
    const sides: ScopeSide[] = side === 'both' ? ['see', 'act'] : [side]
    const opts = SCOPES.filter((s) => sides.some((x) => choices(r, x).includes(s)))
    const prefix = side === 'see' ? 'Sees ' : side === 'act' ? 'Acts on ' : ''
    const value = side === 'both' ? scopeOf(r, actPerms(r).length ? 'act' : 'see') : scopeOf(r, side)
    if (opts.length < 2)
      return (
        <span className="text-13">
          {prefix}
          {SCOPE_NAME[opts[0] ?? 'company'].toLowerCase()}
        </span>
      )
    const seg = (
      <Seg
        label={`${r.label}: ${side === 'see' ? 'sees' : side === 'act' ? 'acts on' : 'whose records'}`}
        value={value}
        options={opts.map((s) => [s, SHORT[s]] as const)}
        onChange={(sc) => (locked ? undefined : pickScope(r, sides, sc))}
      />
    )
    return prefix ? (
      <span className="flex items-center gap-2 text-xs">
        {prefix}
        {seg}
      </span>
    ) : (
      seg
    )
  }

  const split = (r: Row) => {
    const see = heldScope(g, r, 'see')
    const act = heldScope(g, r, 'act')
    return !!see && !!act && see !== act
  }

  const cell = (r: Row, a: Action) => {
    const ks = r.cells[a]
    if (!ks) return null
    const side = sideOf(a)
    const odd = ks.map((k) => g[k]).find((s) => s && s !== scopeOf(r, side))
    const word = ACTIONS.find(([x]) => x === a)?.[1] ?? a
    const what = ks.map((k) => PERMISSIONS[k].label).join('; ')
    return (
      <span className="grid justify-items-center gap-1" title={what}>
        <Tick
          label={`${r.label}, ${word}: ${what}`}
          state={cellState(g, ks)}
          disabled={locked}
          onChange={(on) => onChange(setPerms(g, ks, on ? scopeOf(r, side) : null))}
        />
        {odd ? <span className="text-xs">{scopeShort(odd)}</span> : null}
      </span>
    )
  }

  const moreRow = (r: Row) => (
    <tr>
      <td colSpan={ACTIONS.length + 1}>
        <span className="flex flex-wrap gap-x-5 gap-y-2 text-13" role="group" aria-label={`${r.label}: more actions`}>
          {r.more.map((k: Permission) => (
            <span key={k} className="tf-choice items-center">
              <Tick
                label={PERMISSIONS[k].label}
                state={g[k] ? 'on' : 'off'}
                disabled={locked}
                onChange={(on) => onChange(setPerms(g, [k], on ? scopeOf(r, 'act') : null))}
              />
              <span aria-hidden="true">{PERMISSIONS[k].label}</span>
              {g[k] && g[k] !== scopeOf(r, 'act') ? <span className="text-xs">({scopeShort(g[k])})</span> : null}
            </span>
          ))}
        </span>
      </td>
    </tr>
  )

  const head = (r: Row) => {
    const shown = more.includes(r.area)
    return (
      <span className="grid justify-items-start gap-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{r.label}</span>
          {sensitive(r) ? <Chip kind="r">Sensitive</Chip> : null}
        </span>
        {split(r) ? (
          <>
            {scopeSeg(r, 'see')}
            {scopeSeg(r, 'act')}
          </>
        ) : (
          scopeSeg(r, seePerms(r).length && actPerms(r).length ? 'both' : seePerms(r).length ? 'see' : 'act')
        )}
        {r.more.length ? (
          <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" aria-expanded={shown} onClick={() => setMore((o) => (shown ? o.filter((x) => x !== r.area) : [...o, r.area]))}>
            {shown ? 'Fewer actions' : `${r.more.length} more actions`}
            {countHeld(g, r.more) ? ` · ${countHeld(g, r.more)} on` : ''}
          </LinkButton>
        ) : null}
      </span>
    )
  }

  const row = (r: Row) => (
    <Fragment key={r.area}>
      <tr>
        <td>{head(r)}</td>
        {ACTIONS.map(([a]) => (
          <td key={a} className="text-center">
            {cell(r, a)}
          </td>
        ))}
      </tr>
      {more.includes(r.area) ? moreRow(r) : null}
    </Fragment>
  )

  const card = (r: Row) => (
    <li key={r.area} className="grid gap-3 border-t p-4">
      {head(r)}
      <span className="flex flex-wrap gap-x-5 gap-y-3 text-13" role="group" aria-label={`${r.label}: actions`}>
        {ACTIONS.flatMap(([a, w]) => {
          const ks = r.cells[a]
          return ks ? [
            <span key={a} className="tf-choice items-center">
              {cell(r, a)}
              <span aria-hidden="true">{w}</span>
            </span>,
          ] : []
        })}
      </span>
      {more.includes(r.area) ? (
        <span className="flex flex-wrap gap-x-5 gap-y-3 text-13" role="group" aria-label={`${r.label}: more actions`}>
          {r.more.map((k) => (
            <span key={k} className="tf-choice items-center">
              <Tick label={PERMISSIONS[k].label} state={g[k] ? 'on' : 'off'} disabled={locked} onChange={(on) => onChange(setPerms(g, [k], on ? scopeOf(r, 'act') : null))} />
              <span aria-hidden="true">{PERMISSIONS[k].label}</span>
            </span>
          ))}
        </span>
      ) : null}
    </li>
  )

  return (
    <div className="grid min-w-0 gap-3">
      {MODULES.map((m) => {
        const [held, all] = moduleCount(g, m)
        const ks = m.rows.flatMap((r) => ACTIONS.flatMap(([a]) => r.cells[a] ?? []))
        const isOpen = open.includes(m.key)
        return (
          <Card key={m.key} style={{ minWidth: 0 }}>
            <div className="flex items-center gap-3 p-4">
              <Tick label={`All of ${m.label}`} state={cellState(g, ks)} disabled={locked} onChange={(on) => tickModule(m, on)} />
              <Press
                label={`${m.label}, ${held} of ${all} given`}
                className="flex flex-1 items-center gap-3 text-left pointer-coarse:min-h-11 max-sm:min-h-11"
                aria-expanded={isOpen}
                onClick={() => setOpen((o) => (isOpen ? o.filter((x) => x !== m.key) : [...o, m.key]))}
              >
                <span className="text-primary">
                  <Glyph d={ICON[m.key] ?? ''} />
                </span>
                <span className="flex-1 font-semibold">{m.label}</span>
                {m.rows.every(sensitive) ? <Chip kind="r">Sensitive</Chip> : null}
                <Chip kind={held ? 'b' : 'n'} plain>
                  {held} of {all}
                </Chip>
                <Glyph d="m6 9 6 6 6-6" turn={isOpen} />
              </Press>
            </div>
            {isOpen && phone ? (
              <ul className="m-0 list-none p-0">{m.rows.map(card)}</ul>
            ) : isOpen ? (
              <MatrixTable label={`${m.label}: what this role can do`} min={620} style={{ tableLayout: 'fixed' }}>
                <colgroup>
                  <col style={{ width: '34%' }} />
                  {ACTIONS.map(([a]) => (
                    <col key={a} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <Th>Sub-module and whose records</Th>
                    {ACTIONS.map(([a, w]) => (
                      <Th key={a} className="text-center">
                        {w}
                      </Th>
                    ))}
                  </tr>
                </thead>
                <tbody>{m.rows.map(row)}</tbody>
              </MatrixTable>
            ) : null}
          </Card>
        )
      })}
    </div>
  )
}
