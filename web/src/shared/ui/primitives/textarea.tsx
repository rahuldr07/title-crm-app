import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn('tf-textarea', className)}
      {...props}
    />
  )
}
