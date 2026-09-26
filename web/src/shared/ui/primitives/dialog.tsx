import type { ComponentProps } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export const Dialog = DialogPrimitive.Root

export function DialogTitle(props: ComponentProps<'h3'>) {
  return (
    <DialogPrimitive.Title asChild>
      <h3 className="text-h3 font-[650]" {...props} />
    </DialogPrimitive.Title>
  )
}

export function DialogContent({ className, ...props }: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-60 grid place-items-center bg-[rgba(15,23,42,0.5)] p-5 backdrop-blur-[3px] duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
        <DialogPrimitive.Content
          className={cn(
            'max-h-[88vh] w-full max-w-[520px] overflow-auto rounded-[13px] bg-card shadow-[0_24px_60px_rgba(15,23,42,0.3)] outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:zoom-in-95',
            className,
          )}
          {...props}
        />
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  )
}
