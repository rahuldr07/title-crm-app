import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export const control =
  'w-full rounded-md border border-hair bg-tint px-3 py-2 text-body transition-[border-color,box-shadow,background] duration-150 focus:border-brand focus:bg-card focus:shadow-ring focus:outline-none'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        control,
        '[&[readonly]]:cursor-default [&[readonly]]:border-dashed [&[readonly]]:bg-tint2',
        className,
      )}
      {...props}
    />
  )
}
