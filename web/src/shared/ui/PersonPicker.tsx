import type { CSSProperties } from 'react'
import type { Person } from '@/data/types'
import { Combobox, type ListOpt } from './Combobox'

const NONE = '\0none'
const LEAVE = 'On leave today'

export interface PersonPickerProps {
  label: string
  people: readonly Person[]
  value: string
  onChange: (id: string) => void
  stage: string
  onOverTarget?: (person: Person) => void
  placeholder?: string
  clear?: string
  note?: (person: Person) => string | undefined
  disabled?: boolean
  why?: string
  id?: string
  style?: CSSProperties
  'aria-describedby'?: string | undefined
}

const atTarget = (p: Person) => p.open >= p.cap

export function PersonPicker({ people, value, onChange, stage, onOverTarget, clear, note, ...rest }: PersonPickerProps) {
  const listed = people.filter((p) => p.dep.includes(stage) && (p.active !== false || p.id === value))
  const options: ListOpt<string>[] = listed.map((p) => {
    const leave = p.avail === 'leave'
    const desc = leave ? LEAVE : (note?.(p) ?? (atTarget(p) ? 'At target. Picking them asks why.' : undefined))
    return {
      v: p.id,
      label: p.n,
      avatar: p.n,
      ...(leave ? { disabled: LEAVE } : { meta: `${p.open}/${p.cap}`, load: { done: p.open, target: p.cap } }),
      ...(desc ? { desc } : {}),
    }
  })
  if (clear) options.push({ v: NONE, label: clear })
  return (
    <Combobox
      {...rest}
      value={value}
      options={options}
      search
      onChange={(id) => {
        const who = listed.find((p) => p.id === id)
        if (id === NONE) onChange('')
        else if (who && atTarget(who) && onOverTarget) onOverTarget(who)
        else onChange(id)
      }}
    />
  )
}
