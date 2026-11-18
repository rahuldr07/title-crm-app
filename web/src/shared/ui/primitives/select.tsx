import type { ComponentProps } from 'react'
import { Select as SelectPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'

export const Select = SelectPrimitive.Root

export function Chevron({ className }: { className?: string }) {
  return (
    <svg width="10" height="7" viewBox="0 0 10 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="m1 1 4 4 4-4" />
    </svg>
  )
}

export const panelLook = 'z-100 overflow-hidden rounded-md border border-border bg-card text-sm text-foreground shadow-lg'

export const itemLook = 'cursor-default rounded-sm px-2.5 py-1.5 whitespace-nowrap outline-none select-none data-[state=checked]:font-semibold'

export function Check() {
  return (
    <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m2 5 2 2 4-5" />
    </svg>
  )
}

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger className={cn('tf-trigger', className)} {...props}>
      {children}
      <SelectPrimitive.Icon asChild>
        <Chevron className="tf-trigger__chev" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

export function SelectContent({ children }: { children: ComponentProps<typeof SelectPrimitive.Viewport>['children'] }) {
  const look = useLook()
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content position="popper" sideOffset={6} data-look={look} onEscapeKeyDown={(e) => e.stopPropagation()} className="tf-pop">
        <SelectPrimitive.Viewport className="tf-listbox">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

export function SelectItem({ children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item className="tf-option" {...props}>
      <span className="tf-option__mark">
        <Check />
      </span>
      <span className="tf-option__main">
        <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      </span>
    </SelectPrimitive.Item>
  )
}
