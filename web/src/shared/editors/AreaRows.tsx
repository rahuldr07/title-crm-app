import { Chip } from '@/shared/ui/Chip'
import { Select, Switch } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import { AREAS, PERMISSIONS, type Permission, type PermissionScope } from '@/domain/auth/registry'
import {
  AREA_KEYS,
  SCOPES,
  clip,
  inArea,
  levelsOf,
  rowOf,
  setOne,
  setRow,
  switchesOf,
  type Area,
  type Grants,
  type Level,
} from '@/domain/auth/grants'

const LEVEL_NAME: Record<Level, string> = { none: 'None', view: 'View', work: 'Work', manage: 'Manage', settings: 'Settings' }
const SCOPE_NAME: Record<PermissionScope, string> = { own: 'Own', department: 'Department', company: 'Company' }

const scopesIn = (area: Area): PermissionScope[] =>
  SCOPES.filter((s) => inArea(area).some((k) => (PERMISSIONS[k].scopes as readonly string[]).includes(s)))

const widestOf = (k: Permission): PermissionScope => [...(PERMISSIONS[k].scopes as readonly PermissionScope[])].pop() ?? 'company'

export function AreaRows({ g, onChange, locked }: { g: Grants; onChange: (g: Grants) => void; locked: boolean }) {
  return (
    <List>
      {AREA_KEYS.map((area) => {
        const row = rowOf(g, area)
        const levels = levelsOf(area)
        const scopes = scopesIn(area)
        const name = AREAS[area].label
        const levelled = inArea(area).filter((k) => PERMISSIONS[k].level !== 'switch')
        const leftOff = row.lv === 'none' ? [] : levelled.filter((k) => !g[k] && LEVEL_ORDER(k) <= LEVEL_ORDER_OF(row.lv) && !clip(k, row.sc))
        const switches = switchesOf(area)
        const advanced = levelled.length > 0 && !locked
        const open = levels.length <= 1 || row.lv !== 'none' || switches.some((k) => g[k])
        return (
          <ListItem
            key={area}
            wrap
            title={
              <>
                {name} {row.custom ? <Chip kind="b">Custom</Chip> : null}
              </>
            }
            detail={AREAS[area].sensitive ? 'Sensitive area' : undefined}
            right={
              levels.length > 1 ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Select
                    label={`${name} level`}
                    value={row.lv}
                    disabled={locked}
                    why="The owner holds everything, so its areas cannot change."
                    options={levels.map((lv) => [lv, LEVEL_NAME[lv]] as const)}
                    onChange={(lv) => onChange(setRow(g, area, lv, row.sc))}
                  />
                  {row.lv !== 'none' && scopes.length > 1 ? (
                    <Select
                      label={`${name} scope`}
                      value={scopes.includes(row.sc) ? row.sc : (scopes[scopes.length - 1] ?? 'company')}
                      disabled={locked}
                      why="The owner holds everything, so its areas cannot change."
                      options={scopes.map((s) => [s, SCOPE_NAME[s]] as const)}
                      onChange={(sc) => onChange(setRow(g, area, row.lv, sc))}
                    />
                  ) : null}
                </div>
              ) : undefined
            }
            below={
              open && (switches.length || advanced) ? (
                <details className="text-13">
                  <summary className="cursor-pointer font-semibold">
                    {[switches.length ? `Sensitive (${switches.filter((k) => g[k]).length} of ${switches.length} on)` : '', advanced ? 'advanced' : '']
                      .filter(Boolean)
                      .join(' and ')
                      .replace(/^a/, 'A')}
                  </summary>
                  <div className="mt-2 grid gap-2">
                    {switches.length ? (
                      <div className="grid gap-1.5" role="group" aria-label={`${name}: sensitive`}>
                        {switches.map((k) => (
                          <span key={k} className="flex items-center justify-between gap-3">
                            {PERMISSIONS[k].label}
                            <Switch
                              label={PERMISSIONS[k].label}
                              checked={!!g[k]}
                              disabled={locked}
                              onChange={(on) => onChange(setOne(g, k, on ? widestOf(k) : null))}
                            />
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {advanced
                      ? levelled.map((k) => (
                          <span key={k} className="flex flex-wrap items-center justify-between gap-2">
                            {PERMISSIONS[k].label}
                            <Select
                              label={`${PERMISSIONS[k].label}: scope`}
                              value={g[k] ?? 'none'}
                              options={[['none', 'None'] as const, ...(PERMISSIONS[k].scopes as readonly PermissionScope[]).map((s) => [s, SCOPE_NAME[s]] as const)]}
                              onChange={(v) => onChange(setOne(g, k, v === 'none' ? null : v))}
                            />
                          </span>
                        ))
                      : null}
                    {advanced && leftOff.length ? (
                      <span>
                        Left off at {SCOPE_NAME[row.sc].toLowerCase()} scope, because each needs a wider one:{' '}
                        {leftOff.map((k) => PERMISSIONS[k].label.toLowerCase()).join('; ')}.
                      </span>
                    ) : null}
                  </div>
                </details>
              ) : undefined
            }
          />
        )
      })}
    </List>
  )
}

const ORDER: readonly string[] = ['none', 'view', 'work', 'manage', 'settings']
const LEVEL_ORDER = (k: Permission) => ORDER.indexOf(PERMISSIONS[k].level)
const LEVEL_ORDER_OF = (lv: Level) => ORDER.indexOf(lv)
