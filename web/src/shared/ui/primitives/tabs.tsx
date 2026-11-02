import type { ComponentProps } from 'react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export function Tabs({ className, ...props }: ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root className={cn('contents', className)} {...props} />
}

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List className={cn('mb-5 flex flex-wrap gap-1 border-b border-hair', className)} {...props} />
  )
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        '-mb-px flex items-center gap-2 border-0 border-b-2 border-transparent px-3.5 py-2 text-body font-medium whitespace-nowrap text-foreground transition-[color,border-color] duration-150 ease-[ease] aria-selected:border-b-brand aria-selected:font-semibold aria-selected:text-brand',
        className,
      )}
      {...props}
    />
  )
}

export const TabsContent = TabsPrimitive.Content
