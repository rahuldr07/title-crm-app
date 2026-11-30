import { cloneElement, type FocusEvent, type ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from './primitives/tooltip'
import { useLook } from './look'

const keyboardOnly = (e: FocusEvent<HTMLElement>) => {
  if (!e.currentTarget.matches(':focus-visible')) e.preventDefault()
}

interface Named {
  'aria-label'?: string
  'aria-description'?: string
  'data-tip'?: string
}

export function Tip({ text, children }: { text: string | undefined; children: ReactElement<Named> }) {
  const look = useLook()
  if (!text) return children
  if (look !== 'classic') {
    const said: Named = children.props['aria-label'] === text ? {} : { 'aria-description': text }
    return cloneElement(children, { 'data-tip': text, ...said })
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild data-tipped="" onFocus={keyboardOnly}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}
