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
      <SheetPrimitive.Overlay className="fixed inset-0 z-55 bg-(--overlay) data-[state=open]:animate-[tf-fade-in_220ms_var(--ease-out)]" />
      <SheetPrimitive.Content
        aria-describedby={undefined}
        className="fixed inset-y-0 left-0 z-60 data-[state=open]:animate-[tf-drawer-in_220ms_var(--ease-out)]"
        {...props}
      >
        <SheetPrimitive.Title className="sr-only">{title}</SheetPrimitive.Title>
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}
