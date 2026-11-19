import type { ComponentProps } from 'react'
import { Tooltip as TooltipPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'
import { useLook } from '@/shared/ui/look'

export function TooltipProvider(props: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={300} {...props} />
}

export const Tooltip = TooltipPrimitive.Root

export const TooltipTrigger = TooltipPrimitive.Trigger

export function TooltipContent({ className, sideOffset = 6, ...props }: ComponentProps<typeof TooltipPrimitive.Content>) {
  const look = useLook()
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-look={look}
        sideOffset={sideOffset}
        className={cn(
          'z-70 animate-[tf-pop-in_var(--duration-base)_var(--ease-out)] print:hidden',
          look === 'classic' ? 'max-w-[280px] rounded-(--radius-md) bg-(--sidebar) px-2.5 py-1.5 font-sans text-13 font-medium text-white shadow-(--shadow-lg) dark:border dark:border-border' : 'tf-tooltip',
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
}
