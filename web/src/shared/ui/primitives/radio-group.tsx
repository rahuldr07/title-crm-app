import type { ComponentProps } from 'react'
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export function RadioGroup({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      className={cn('inline-flex gap-0.5 rounded-[9px] bg-tint2 p-[3px]', className)}
      {...props}
    />
  )
}

export function RadioGroupItem({ className, ...props }: ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      className={cn(
        'rounded-[5px] px-[13px] py-1.5 text-small font-medium text-ink transition-[background,color] duration-150 ease-[ease] data-[state=checked]:bg-card data-[state=checked]:font-semibold data-[state=checked]:shadow-[0_1px_3px_rgba(15,23,42,0.1)]',
        className,
      )}
      {...props}
    />
  )
}
