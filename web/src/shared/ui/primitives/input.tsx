import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export const control = 'tf-input'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(control, '[&[readonly]]:cursor-default [&[readonly]]:border-dashed', className)}
      {...props}
    />
  )
}
