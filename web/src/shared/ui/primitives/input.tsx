import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export const control =
  'w-full rounded-[9px] border border-hair bg-tint px-[11px] py-[7px] text-body transition-[border-color,box-shadow,background] duration-150 focus:border-brand focus:bg-white focus:shadow-[0_0_0_3px_var(--brandsoft)] focus:outline-none'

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
