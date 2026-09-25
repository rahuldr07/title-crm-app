import type { FocusEvent, ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from './primitives/tooltip'

const keyboardOnly = (e: FocusEvent<HTMLElement>) => {
  if (!e.currentTarget.matches(':focus-visible')) e.preventDefault()
}

export function Tip({ text, children }: { text: string | undefined; children: ReactElement }) {
  if (!text) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild onFocus={keyboardOnly}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}
