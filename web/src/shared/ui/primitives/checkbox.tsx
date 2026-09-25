import type { ComponentProps } from 'react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'size-[13px] shrink-0 cursor-default rounded-[2px] bg-white text-white shadow-[inset_0_0_0_1px_#767676] hover:shadow-[inset_0_0_0_1px_#4f4f4f] disabled:bg-[#f8f8f8] disabled:text-[#efefef] disabled:shadow-[inset_0_0_0_1px_#d1d1d1] data-[state=checked]:bg-[#0075ff] data-[state=checked]:shadow-none data-[state=checked]:disabled:bg-[#d1d1d1] in-[.si-check]:size-[18px] in-[.si-check]:data-[state=checked]:bg-(--si-teal)',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="block size-full">
        <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden className="block size-full">
          <path d="m2 5 2 2 4-5" />
        </svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}
