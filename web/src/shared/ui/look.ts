import { createContext, useContext } from 'react'

export const LookContext = createContext<'classic' | undefined>(undefined)

export function useLook() {
  return useContext(LookContext)
}
