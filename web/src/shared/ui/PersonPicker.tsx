import type { CSSProperties } from 'react'
import type { Person } from '@/data/types'
import { targetState } from '@/domain/orders/dayLoad'
import { useRuleBook } from '@/domain/assignment/rules'
import { useOrders } from '@/domain/orders/orders'
import { Combobox, type ListOpt } from './Combobox'
import { personOptions } from './personOptions'

const NONE = '\0none'

export interface PersonPickerProps {
  label: string
  people?: readonly Person[]
  options?: readonly ListOpt<string>[]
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

export function PersonPicker({ people = [], options: given, value, onChange, stage, onOverTarget, clear, note, ...rest }: PersonPickerProps) {
  const orders = useOrders()
  useRuleBook()
  const listed = people.filter((p) => p.dep.includes(stage) && (p.active !== false || p.id === value))
  const options = given ? [...given] : personOptions(people, stage, value, orders, note)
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
        else if (who && onOverTarget && targetState(who, orders).atTarget) onOverTarget(who)
        else onChange(id)
      }}
    />
  )
}
