import { useId, useRef } from 'react'
import { cn } from '@/shared/lib/cn'
import { IconButton } from './Button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './primitives/dropdown-menu'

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
      className={cn('flex-col items-start pl-2.5', danger && !refused && 'text-bad')}
      onSelect={(e) => {
        if (refused) e.preventDefault()
        else pick(onSelect)
      }}
    >
      <span className={refused ? 'opacity-45' : undefined}>{label}</span>
      {refused ? (
        <span id={why} className="max-w-[260px] text-label whitespace-normal">
          {refused}
        </span>
      ) : null}
    </DropdownMenuItem>
  )
}

export function RowActions({ name, actions }: { name: string; actions: RowAction[] }) {
  const picked = useRef<(() => void) | null>(null)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton variant="outline" size="sm" label={`Actions for ${name}`}>
          ⋯
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        onCloseAutoFocus={() => {
          const run = picked.current
          picked.current = null
          run?.()
        }}
      >
        {actions.map((a) => (
          <Item key={a.label} action={a} pick={(run) => (picked.current = run)} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
