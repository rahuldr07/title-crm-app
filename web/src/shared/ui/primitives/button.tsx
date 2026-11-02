import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/cn'

const btn =
  'inline-flex items-center gap-2 whitespace-nowrap rounded-md px-4 py-2 text-center text-body font-semibold transition-[translate,box-shadow,filter] duration-140 ease-[ease] hover:-translate-y-px active:translate-none disabled:cursor-not-allowed disabled:opacity-45 disabled:translate-none disabled:filter-none'

const pill =
  'pill flex items-center gap-2 rounded-md px-3 py-1.5 text-small font-medium text-foreground transition-[background,color] duration-130 ease-[ease] hover:bg-bg aria-pressed:bg-brandsoft aria-pressed:font-semibold aria-pressed:text-brand'

export const buttonVariants = cva('', {
  variants: {
    variant: {
      primary: `${btn} bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active`,
      ghost: `${btn} bg-card text-foreground inset-ring inset-ring-hair hover:bg-tint hover:inset-ring-(--hair2) hover:shadow-sh1`,
      danger: `${btn} bg-card text-bad inset-ring inset-ring-(--badline) hover:bg-badsoft`,
      pill,
      urgent: `${pill} text-bad aria-pressed:bg-badsoft aria-pressed:text-bad`,
      link: 'inline-flex min-h-6 min-w-6 items-center',
      eyebrow:
        'inline-flex items-center gap-1 pb-1 font-mono text-eyebrow font-semibold tracking-[0.09em] text-foreground uppercase transition-[color] duration-150 ease-[ease] hover:text-brand print:hidden',
    },
    small: { true: 'px-3 py-1.5 text-small' },
  },
})

export function Button({
  className,
  variant,
  small,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, small }), className)} {...props} />
}
