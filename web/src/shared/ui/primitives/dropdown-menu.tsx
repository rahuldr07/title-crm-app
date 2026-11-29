import { Icon } from '@/shared/ui/Icon'
import type { ComponentProps } from 'react'
import { DropdownMenu as Menu } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'

export const DropdownMenu = Menu.Root
export const DropdownMenuTrigger = Menu.Trigger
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
        className={cn('tf-menu z-70', className)}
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
    <Icon name="check" />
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

