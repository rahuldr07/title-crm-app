import { Chip } from '@/shared/ui/Chip'
import { Select, Switch } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import { AREAS, PERMISSIONS, type Permission, type PermissionScope } from '@/domain/auth/registry'
import type { Grants } from '@/domain/auth/grants'
import { SCOPE_NAME, permLabel, permNote, rowOfArea, setPerms } from '@/domain/auth/modules'

const LOCKED = 'The owner holds everything, so its access cannot change.'

const allowed = (k: Permission) => PERMISSIONS[k].scopes as readonly PermissionScope[]

export function RoleSwitches({ keys, g, onChange, locked }: { keys: readonly Permission[]; g: Grants; onChange: (g: Grants) => void; locked: boolean }) {
  return (
    <List>
      {keys.map((k) => {
        const p = PERMISSIONS[k]
        const scopes = allowed(k)
        const area = p.area
        const label = permLabel(k)
        return (
          <ListItem
            key={k}
            wrap
            title={label}
            detail={
              <span className="flex flex-wrap items-center gap-1.5">
                {permNote(k) ?? rowOfArea(area)?.label ?? AREAS[area].label}
                {p.passkey ? <Chip kind="r">Needs a passkey</Chip> : p.stepUp ? <Chip kind="b">Asks to confirm identity</Chip> : null}
              </span>
            }
            right={
              <span className="flex flex-wrap items-center justify-end gap-2">
                {g[k] && scopes.length > 1 ? (
                  <Select
                    label={`${label}: whose records`}
                    value={g[k] ?? scopes[0] ?? 'company'}
                    disabled={locked}
                    why={LOCKED}
                    options={scopes.map((s) => [s, SCOPE_NAME[s]] as const)}
                    onChange={(sc) => onChange(setPerms(g, [k], sc))}
                  />
                ) : null}
                <Switch
                  label={label}
                  checked={!!g[k]}
                  disabled={locked}
                  onChange={(on) => onChange(setPerms(g, [k], on ? (scopes[scopes.length - 1] ?? 'company') : null))}
                />
              </span>
            }
          />
        )
      })}
    </List>
  )
}
