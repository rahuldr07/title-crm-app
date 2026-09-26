import type { ComponentProps } from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { cn } from '@/shared/lib/cn'
import { itemLook } from './select'

export const Command = CommandPrimitive

export function CommandInput({ className, ...props }: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <CommandPrimitive.Input
      data-slot="command-input"
      className={cn('w-full border-b border-hair bg-transparent px-[11px] py-[8px] text-body outline-none', className)}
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
  return <CommandPrimitive.Empty data-slot="command-empty" className="px-[10px] py-[6px]" {...props} />
}

export function CommandGroup(props: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className="**:[[cmdk-group-heading]]:px-[10px] **:[[cmdk-group-heading]]:pt-[6px] **:[[cmdk-group-heading]]:pb-[4px] **:[[cmdk-group-heading]]:font-mono **:[[cmdk-group-heading]]:text-eyebrow **:[[cmdk-group-heading]]:font-semibold **:[[cmdk-group-heading]]:tracking-[0.09em] **:[[cmdk-group-heading]]:uppercase"
      {...props}
    />
  )
}

export function CommandItem({ className, ...props }: ComponentProps<typeof CommandPrimitive.Item>) {
  return <CommandPrimitive.Item data-slot="command-item" className={cn(itemLook, 'data-[selected=true]:bg-brandsoft', className)} {...props} />
}
