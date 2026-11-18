import type { ComponentProps } from 'react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'
import { panelLook } from './select'

export const Popover = PopoverPrimitive.Root

export const PopoverTrigger = PopoverPrimitive.Trigger

export const PopoverAnchor = PopoverPrimitive.Anchor

export function PopoverContent({ className, ...props }: ComponentProps<typeof PopoverPrimitive.Content>) {
  const look = useLook()
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        data-look={look}
        align="start"
        sideOffset={4}
        onEscapeKeyDown={(e) => e.stopPropagation()}
        className={cn(panelLook, 'min-w-(--radix-popover-trigger-width) outline-none', className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

export function PopoverPanel({ className, ...props }: ComponentProps<typeof PopoverPrimitive.Content>) {
  const look = useLook()
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-look={look}
        align="start"
        sideOffset={6}
        onEscapeKeyDown={(e) => e.stopPropagation()}
        className={cn('tf-pop', className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}
