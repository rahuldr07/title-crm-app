import { Icon } from '@/shared/ui/Icon'
import type { ComponentProps } from 'react'
import { Select as SelectPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'

export const Select = SelectPrimitive.Root

export function Chevron({ className }: { className?: string }) {
  return (
    <Icon name="down" size={16} className={className} />
  )
}

export const itemLook = 'cursor-default rounded-ctl px-3 py-2 whitespace-nowrap outline-none select-none data-[state=checked]:font-semibold'

export function Check() {
  return (
    <Icon name="check" />
  )
}

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger className={cn('tf-trigger', className)} {...props}>
      {children}
      <SelectPrimitive.Icon asChild>
        <Chevron className="tf-trigger__chev" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

export function SelectContent({ children }: { children: ComponentProps<typeof SelectPrimitive.Viewport>['children'] }) {
  const look = useLook()
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content position="popper" sideOffset={6} data-look={look} onEscapeKeyDown={(e) => e.stopPropagation()} className="tf-pop">
        <SelectPrimitive.Viewport className="tf-listbox">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

export function SelectItem({ children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item className="tf-option" {...props}>
      <span className="tf-option__mark">
        <Check />
      </span>
      <span className="tf-option__main">
        <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      </span>
    </SelectPrimitive.Item>
  )
}
