import { Fragment, useId, useRef, type ReactElement, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { IconButton } from './Button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './primitives/dropdown-menu'

export interface RowAction {
  label: string
  onSelect: () => void
  refused?: string | null
  danger?: boolean
}

export const moveActions = (name: string, i: number, count: number, move: (dir: -1 | 1) => void): RowAction[] => [
  { label: 'Move up', refused: i === 0 ? `${name} is already first.` : null, onSelect: () => move(-1) },
  { label: 'Move down', refused: i === count - 1 ? `${name} is already last.` : null, onSelect: () => move(1) },
]

function Item({ action, pick }: { action: RowAction; pick: (run: () => void) => void }) {
  const { label, onSelect, refused, danger } = action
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
        {refused ? (
          <span id={why} className="max-w-[260px] text-13 whitespace-normal">
            {refused}
          </span>
        ) : null}
      </span>
    </DropdownMenuItem>
  )
}

export function RowActions({ name, actions, trigger, head }: { name: string; actions: RowAction[]; trigger?: ReactElement; head?: ReactNode }) {
  const picked = useRef<(() => void) | null>(null)
  const ordered = [...actions.filter((a) => !a.danger), ...actions.filter((a) => a.danger)]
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
        {ordered.map((a, i) => (
          <Fragment key={a.label}>
            {a.danger && i > 0 && !ordered[i - 1]?.danger ? <DropdownMenuSeparator /> : null}
            <Item action={a} pick={(run) => (picked.current = run)} />
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
