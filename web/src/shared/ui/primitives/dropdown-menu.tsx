import type { ComponentProps } from 'react'
import { DropdownMenu as Menu } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'

export const DropdownMenu = Menu.Root
export const DropdownMenuTrigger = Menu.Trigger
export const DropdownMenuRadioGroup = Menu.RadioGroup
export const DropdownMenuGroup = Menu.Group

export function DropdownMenuContent({ className, ...props }: ComponentProps<typeof Menu.Content>) {
  const look = useLook()
  return (
    <Menu.Portal>
      <Menu.Content
        data-slot="dropdown-menu-content"
        data-look={look}
        sideOffset={6}
        align="end"
        className={cn('tf-menu z-50', className)}
        {...props}
      />
    </Menu.Portal>
  )
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Menu.Label>) {
  return (
    <Menu.Label
      data-slot="dropdown-menu-label"
      className={cn('tf-menu__label', className)}
      {...props}
    />
  )
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof Menu.Separator>) {
  return <Menu.Separator data-slot="dropdown-menu-separator" className={cn('tf-menu__sep', className)} {...props} />
}

const item = 'tf-menu__item'

function Tick() {
  return (
    <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden className="size-2.5">
      <path d="m2 5 2 2 4-5" />
    </svg>
  )
}

export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof Menu.Item>) {
  return <Menu.Item data-slot="dropdown-menu-item" className={cn(item, className)} {...props} />
}

export function DropdownMenuCheckboxItem({ className, children, ...props }: ComponentProps<typeof Menu.CheckboxItem>) {
  return (
    <Menu.CheckboxItem data-slot="dropdown-menu-checkbox-item" className={cn(item, 'relative pl-7', className)} {...props}>
      <span className="absolute left-2.5 flex">
        <Menu.ItemIndicator>
          <Tick />
        </Menu.ItemIndicator>
      </span>
      {children}
    </Menu.CheckboxItem>
  )
}

export function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem data-slot="dropdown-menu-radio-item" className={cn(item, 'relative pl-7', className)} {...props}>
      <span className="absolute left-2.5 flex">
        <Menu.ItemIndicator>
          <span className="block size-1.5 rounded-full bg-current" />
        </Menu.ItemIndicator>
      </span>
      {children}
    </Menu.RadioItem>
  )
}
