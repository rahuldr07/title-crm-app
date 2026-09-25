import type { ComponentProps } from 'react'
import { Dialog as SheetPrimitive } from 'radix-ui'

export const Sheet = SheetPrimitive.Root

export function SheetContent({
  title,
  children,
  ...props
}: ComponentProps<typeof SheetPrimitive.Content> & { title: string }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-55 bg-[rgba(15,23,42,0.42)]" />
      <SheetPrimitive.Content aria-describedby={undefined} {...props}>
        <SheetPrimitive.Title className="sr-only">{title}</SheetPrimitive.Title>
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}
