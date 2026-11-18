import type { ComponentProps } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'

export const Dialog = DialogPrimitive.Root

export function DialogTitle({ className, ...props }: ComponentProps<'h2'>) {
  return (
    <DialogPrimitive.Title asChild>
      <h2 className={cn('tf-dialog__title', className)} {...props} />
    </DialogPrimitive.Title>
  )
}

const WIDTH = { sm: 'tf-dialog--sm', md: '', lg: 'tf-dialog--lg' }

export function DialogContent({
  className,
  size = 'md',
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { size?: keyof typeof WIDTH }) {
  const look = useLook()
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="tf-scrim">
        <DialogPrimitive.Content data-look={look} className={cn('tf-dialog outline-none', WIDTH[size], className)} {...props} />
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  )
}
