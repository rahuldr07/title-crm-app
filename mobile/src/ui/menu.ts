import { createContext, use } from 'react'

export const MenuContext = createContext<{ open: () => void } | null>(null)

export const useMenu = () => use(MenuContext)
