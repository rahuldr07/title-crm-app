import { use } from 'react'
import { FieldContext } from './fieldContext'
import { nameOf } from './naming'

export type Own<P> = Omit<P, 'aria-label' | 'aria-labelledby' | 'aria-invalid' | 'className' | 'type' | 'prefix'> & { 'aria-invalid'?: boolean }

export const monoFace = 'font-mono tabular-nums'

export function useName(
  named: { label?: string | undefined; field?: boolean | undefined },
  id?: string,
  describedBy?: string,
  invalid?: boolean,
) {
  return nameOf(named, use(FieldContext), { id, describedBy, invalid })
}

export function useBound(field: boolean | undefined, own: { value?: unknown; onChange?: unknown }) {
  const control = use(FieldContext)?.control
  return field && control && own.value === undefined && own.onChange === undefined ? control : undefined
}

export const useFieldRef = (field: boolean | undefined) => (field ? use(FieldContext)?.control?.ref : undefined)
