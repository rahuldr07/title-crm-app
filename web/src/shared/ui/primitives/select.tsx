import type { ComponentProps } from 'react'
import { Select as SelectPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { control } from './input'

export const Select = SelectPrimitive.Root

function Chevron({ className }: { className?: string }) {
  return (
    <svg width="10" height="7" viewBox="0 0 10 7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className={className}>
      <path d="m1 1 4 4 4-4" />
    </svg>
  )
}

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(control, 'flex cursor-pointer items-center pr-[3px] pl-[15px] text-left leading-[21px]', className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <Chevron className="ml-[14px] shrink-0" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

const scroll = 'flex justify-center py-1'

export function SelectContent({ children }: { children: ComponentProps<typeof SelectPrimitive.Viewport>['children'] }) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        position="popper"
        sideOffset={4}
        onEscapeKeyDown={(e) => e.stopPropagation()}
        className="z-100 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-[9px] border border-hair bg-card text-body text-ink shadow-[var(--sh2)]"
      >
        <SelectPrimitive.ScrollUpButton className={scroll}>
          <Chevron className="rotate-180" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className={scroll}>
          <Chevron />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

export function SelectItem({ children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className="cursor-default rounded-[6px] px-[10px] py-[6px] whitespace-nowrap outline-none select-none data-highlighted:bg-brandsoft data-[state=checked]:font-semibold"
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}
