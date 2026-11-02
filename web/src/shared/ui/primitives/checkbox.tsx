import type { ComponentProps } from 'react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import { cn } from '@/shared/lib/cn'

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        '-m-1 size-6 shrink-0 cursor-default rounded-sm border-3 border-solid border-transparent bg-card bg-clip-padding text-bg inset-ring inset-ring-[color-mix(in_srgb,var(--foreground)_60%,var(--card))] hover:inset-ring-foreground disabled:opacity-45 data-[state=checked]:bg-brand data-[state=checked]:inset-ring-0',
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
