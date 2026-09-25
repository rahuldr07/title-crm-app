import type { ComponentProps } from 'react'
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export function ToggleGroup({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Root>) {
  return (
    <ToggleGroupPrimitive.Root
      className={cn('inline-flex gap-0.5 rounded-[9px] bg-tint2 p-[3px]', className)}
      {...props}
    />
  )
}

export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        'rounded-[5px] px-[13px] py-1.5 text-small font-medium text-ink transition-[background,color] duration-150 ease-[ease] data-[state=on]:bg-card data-[state=on]:font-semibold data-[state=on]:shadow-[0_1px_3px_rgba(15,23,42,0.1)]',
        className,
      )}
      {...props}
    />
  )
}
