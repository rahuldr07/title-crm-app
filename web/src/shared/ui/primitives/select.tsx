import type { ComponentProps } from 'react'
import { Select as SelectPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { control } from './input'

export const Select = SelectPrimitive.Root

export function Chevron({ className }: { className?: string }) {
  return (
    <svg width="10" height="7" viewBox="0 0 10 7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className={className}>
      <path d="m1 1 4 4 4-4" />
    </svg>
  )
}

export const triggerLook = cn(control, 'flex cursor-pointer items-center pr-[3px] pl-[15px] text-left leading-[21px]')

export const panelLook = 'z-100 overflow-hidden rounded-[9px] border border-hair bg-card text-body text-ink shadow-[var(--sh2)]'

export const itemLook = 'cursor-default rounded-[6px] px-[10px] py-[6px] whitespace-nowrap outline-none select-none data-[state=checked]:font-semibold'

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn(triggerLook, className)}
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
        position="popper"
        sideOffset={4}
        onEscapeKeyDown={(e) => e.stopPropagation()}
        className={cn(panelLook, 'max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)')}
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
      className={cn(itemLook, 'data-highlighted:bg-brandsoft')}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}
