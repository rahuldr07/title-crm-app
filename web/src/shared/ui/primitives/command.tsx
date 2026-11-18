import type { ComponentProps } from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { cn } from '@/shared/lib/cn'
import { itemLook } from './select'

export const Command = CommandPrimitive

export function CommandInput({ className, ...props }: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <CommandPrimitive.Input
      data-slot="command-input"
      className={cn('w-full border-b border-border bg-transparent px-3 py-2 text-base outline-none', className)}
      {...props}
    />
  )
}

export function CommandList(props: ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className="max-h-[300px] scroll-py-1 overflow-y-auto p-1"
      {...props}
    />
  )
}

export function CommandEmpty(props: ComponentProps<typeof CommandPrimitive.Empty>) {
  return <CommandPrimitive.Empty data-slot="command-empty" className="px-3 py-2 text-ink2" {...props} />
}

export function CommandGroup(props: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className="**:[[cmdk-group-heading]]:px-3 **:[[cmdk-group-heading]]:pt-2 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-13 **:[[cmdk-group-heading]]:font-semibold **:[[cmdk-group-heading]]:text-ink2"
      {...props}
    />
  )
}

export function CommandItem({ className, ...props }: ComponentProps<typeof CommandPrimitive.Item>) {
  return <CommandPrimitive.Item data-slot="command-item" className={cn(itemLook, 'data-[selected=true]:bg-(--state)', className)} {...props} />
}
