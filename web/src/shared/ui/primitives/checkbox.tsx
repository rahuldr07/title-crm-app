import type { ComponentProps } from 'react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        '-m-[3px] size-6 shrink-0 cursor-default rounded-[5px] border-3 border-solid border-transparent bg-card bg-clip-padding text-bg shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_60%,var(--card))] hover:shadow-[inset_0_0_0_1px_var(--ink)] disabled:opacity-45 data-[state=checked]:bg-brand data-[state=checked]:shadow-none',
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
