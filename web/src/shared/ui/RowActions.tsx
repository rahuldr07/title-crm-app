import { Fragment, useId, useRef, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { groupsOf } from '@/shared/lib/groups'
import { IconButton } from './Button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './primitives/dropdown-menu'

export interface RowAction {
  label: string
  onSelect: () => void
  refused?: string | null
  danger?: boolean
  hint?: string
  group?: string
}

export const moveActions = (name: string, i: number, count: number, move: (dir: -1 | 1) => void): RowAction[] => [
  { label: 'Move up', refused: i === 0 ? `${name} is already first.` : null, onSelect: () => move(-1) },
  { label: 'Move down', refused: i === count - 1 ? `${name} is already last.` : null, onSelect: () => move(1) },
]

function Item({ action, pick }: { action: RowAction; pick: (run: () => void) => void }) {
  const { label, onSelect, refused, danger, hint } = action
  const why = useId()
  return (
    <DropdownMenuItem
      textValue={label}
      aria-disabled={refused ? true : undefined}
      aria-describedby={refused ? why : undefined}
      className={cn(danger && !refused && 'tf-menu__item--danger')}
      onSelect={(e) => {
        if (refused) e.preventDefault()
        else pick(onSelect)
      }}
    >
      <span className="grid gap-0.5">
        <span className={refused ? 'opacity-45' : undefined}>{label}</span>
        {refused || hint ? (
          <span id={refused ? why : undefined} className="max-w-[260px] text-13 font-normal whitespace-normal text-ink2">
            {refused || hint}
          </span>
        ) : null}
      </span>
    </DropdownMenuItem>
  )
}

export function RowActions({ name, actions, trigger, head }: { name: string; actions: RowAction[]; trigger?: ReactElement; head?: ReactNode }) {
  const picked = useRef<(() => void) | null>(null)
  const base = useId()
  const groups = groupsOf(actions, (a) => a.group).map((g) => ({ key: g.key, items: [...g.items.filter((a) => !a.danger), ...g.items.filter((a) => a.danger)] }))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <IconButton variant="outline" size="sm" label={`Actions for ${name}`}>
            ⋯
          </IconButton>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        onCloseAutoFocus={() => {
          const run = picked.current
          picked.current = null
          run?.()
        }}
      >
        {head ? (
          <>
            <DropdownMenuLabel>{head}</DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {groups.map((g, n) => (
          <Fragment key={g.key ?? ''}>
            {n > 0 ? <DropdownMenuSeparator /> : null}
            {g.key ? <DropdownMenuLabel id={`${base}-${n}`}>{g.key}</DropdownMenuLabel> : null}
            <DropdownMenuGroup aria-labelledby={g.key ? `${base}-${n}` : undefined}>
              {g.items.map((a, i) => (
                <Fragment key={a.label}>
                  {a.danger && i > 0 && !g.items[i - 1]?.danger ? <DropdownMenuSeparator /> : null}
                  <Item action={a} pick={(run) => (picked.current = run)} />
                </Fragment>
              ))}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
