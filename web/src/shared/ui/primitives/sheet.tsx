import type { ComponentProps } from 'react'
import { Dialog as SheetPrimitive } from 'radix-ui'

export const Sheet = SheetPrimitive.Root

export function SheetContent({
  title,
  side = 'left',
  children,
  ...props
}: ComponentProps<typeof SheetPrimitive.Content> & { title: string; side?: 'left' | 'right' }) {
  if (side === 'right') {
    return (
      <SheetPrimitive.Portal>
        <SheetPrimitive.Overlay className="tf-scrim tf-scrim--sheet" />
        <SheetPrimitive.Content aria-describedby={undefined} className="tf-sheet outline-none" {...props}>
          <SheetPrimitive.Title className="sr-only">{title}</SheetPrimitive.Title>
          {children}
        </SheetPrimitive.Content>
      </SheetPrimitive.Portal>
    )
  }
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-55 bg-[rgba(15,23,42,0.42)] duration-220 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <SheetPrimitive.Content
        aria-describedby={undefined}
        className="fixed inset-y-0 left-0 z-60 duration-220 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left"
        {...props}
      >
        <SheetPrimitive.Title className="sr-only">{title}</SheetPrimitive.Title>
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}
