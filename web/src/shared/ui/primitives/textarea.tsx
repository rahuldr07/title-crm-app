import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'
import { control } from './input'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(control, 'min-h-[74px] resize-y in-[.chat-compose]:resize-none', className)}
      {...props}
    />
  )
}
