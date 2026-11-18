import { createContext } from 'react'
import type { ControllerRenderProps } from 'react-hook-form'

export interface FieldBinding {
  id?: string | undefined
  labelId?: string | undefined
  label?: string | undefined
  describedBy?: string | undefined
  invalid?: boolean | undefined
  control?: ControllerRenderProps | undefined
}

export const FieldContext = createContext<FieldBinding | null>(null)
