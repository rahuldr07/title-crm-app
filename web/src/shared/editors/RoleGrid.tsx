import { Fragment, useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Checkbox, Select } from '@/shared/ui/Controls'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { PERMISSIONS, type Permission, type PermissionScope } from '@/domain/auth/registry'
import { SCOPES, type Grants } from '@/domain/auth/grants'
import {
  ACTIONS,
  MODULES,
  actPerms,
  cellState,
  choices,
  countHeld,
  heldScope,
  moduleCount,
  seePerms,
  setPerms,
  setSide,
  sideOf,
  type Action,
  type Module,
  type Row,
  type ScopeSide,
  SCOPE_NAME,
  scopeShort,
} from '@/domain/auth/modules'

const LOCKED = 'The owner holds everything, so its access cannot change.'

type Prefs = Record<string, PermissionScope>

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

export function RoleGrid({ g, onChange, locked }: { g: Grants; onChange: (g: Grants) => void; locked: boolean }) {
  const [prefs, setPrefs] = useState<Prefs>({})
  const [open, setOpen] = useState<string[]>([])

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

  const scopePicker = (r: Row, side: ScopeSide | 'both') => {
    const sides: ScopeSide[] = side === 'both' ? ['see', 'act'] : [side]
    const opts = SCOPES.filter((s) => sides.some((x) => choices(r, x).includes(s)))
    const word = side === 'see' ? 'Sees: ' : side === 'act' ? 'Acts on: ' : ''
    const value = side === 'both' ? (heldScope(g, r, 'act') ? scopeOf(r, 'act') : scopeOf(r, actPerms(r).length ? 'act' : 'see')) : scopeOf(r, side)
    if (opts.length < 2) return <span className="text-13">{word}{SCOPE_NAME[opts[0] ?? 'company']}</span>
    return (
      <Select
        label={`${r.label}: ${side === 'see' ? 'sees' : side === 'act' ? 'acts on' : 'whose records'}`}
        value={value}
        disabled={locked}
        why={LOCKED}
        options={opts.map((s) => [s, `${word}${SCOPE_NAME[s]}`] as const)}
        onChange={(sc) => pickScope(r, sides, sc)}
      />
    )
  }

  const split = (r: Row) => {
    const see = heldScope(g, r, 'see')
    const act = heldScope(g, r, 'act')
    return !!see && !!act && see !== act
  }

  const cell = (r: Row, a: Action) => {
    const ks = r.cells[a]
    if (!ks) return <span aria-hidden="true">·</span>
    const state = cellState(g, ks)
    const side = sideOf(a)
    const odd = ks.map((k) => g[k]).find((s) => s && s !== scopeOf(r, side))
    const word = ACTIONS.find(([x]) => x === a)?.[1] ?? a
    return (
      <span className="grid justify-items-center gap-1" title={ks.map((k) => PERMISSIONS[k].label).join('; ')}>
        <Tick
          label={`${r.label}, ${word}: ${ks.map((k) => PERMISSIONS[k].label).join('; ')}`}
          state={state}
          disabled={locked}
          onChange={(on) => onChange(setPerms(g, ks, on ? scopeOf(r, side) : null))}
        />
        {odd ? <span className="text-xs">{scopeShort(odd)}</span> : null}
      </span>
    )
  }

  const moreRow = (r: Row) => (
    <tr>
      <td colSpan={ACTIONS.length + 2}>
        <span className="flex flex-wrap gap-3 text-13" role="group" aria-label={`${r.label}: more actions`}>
          {r.more.map((k: Permission) => (
            <span key={k} className="flex items-center gap-2">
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

  return (
    <MatrixTable label="What this role can do, by module" min={380 + ACTIONS.length * 84}>
      <thead>
        <tr>
          <Th className="min-w-44">Module</Th>
          <Th className="min-w-44">Whose records</Th>
          {ACTIONS.map(([a, w]) => (
            <Th key={a} className="text-center">
              {w}
            </Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {MODULES.map((m) => {
          const [held, all] = moduleCount(g, m)
          const ks = m.rows.flatMap((r) => ACTIONS.flatMap(([a]) => r.cells[a] ?? []))
          return (
            <Fragment key={m.key}>
              <tr>
                <Th scope="colgroup" colSpan={ACTIONS.length + 2}>
                  <span className="flex items-center gap-2">
                    <Tick label={`All of ${m.label}`} state={cellState(g, ks)} disabled={locked} onChange={(on) => tickModule(m, on)} />
                    {m.label}
                    <span className="text-xs font-normal normal-case tracking-normal">
                      {held} of {all}
                    </span>
                  </span>
                </Th>
              </tr>
              {m.rows.map((r) => {
                const shown = open.includes(r.area)
                return (
                  <Fragment key={r.area}>
                    <tr>
                      <td>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{r.label}</span>
                          {r.more.length ? (
                            <Btn
                              variant="ghost"
                              size="sm"
                              aria-expanded={shown}
                              onClick={() => setOpen((o) => (shown ? o.filter((x) => x !== r.area) : [...o, r.area]))}
                            >
                              {shown ? 'Hide more' : `${r.more.length} more`} · {countHeld(g, r.more)} on
                            </Btn>
                          ) : null}
                        </span>
                      </td>
                      <td>
                        <span className="grid gap-1.5">
                          {split(r) ? (
                            <>
                              {scopePicker(r, 'see')}
                              {scopePicker(r, 'act')}
                            </>
                          ) : (
                            scopePicker(r, seePerms(r).length && actPerms(r).length ? 'both' : seePerms(r).length ? 'see' : 'act')
                          )}
                        </span>
                      </td>
                      {ACTIONS.map(([a]) => (
                        <td key={a} className="text-center">
                          {cell(r, a)}
                        </td>
                      ))}
                    </tr>
                    {shown ? moreRow(r) : null}
                  </Fragment>
                )
              })}
            </Fragment>
          )
        })}
      </tbody>
    </MatrixTable>
  )
}
