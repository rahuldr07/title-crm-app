import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/cn'

const btn =
  'inline-flex items-center gap-[7px] whitespace-nowrap rounded-[9px] px-4 py-2 text-center text-body font-semibold transition-[translate,box-shadow,filter] duration-140 ease-[ease] hover:-translate-y-px active:translate-none disabled:cursor-not-allowed disabled:opacity-45 disabled:translate-none disabled:filter-none'

const pill =
  'pill flex items-center gap-[7px] rounded-[9px] px-3 py-1.5 text-small font-medium text-ink transition-[background,color] duration-130 ease-[ease] hover:bg-bg aria-pressed:bg-brandsoft aria-pressed:font-semibold aria-pressed:text-brand'

export const buttonVariants = cva('', {
  variants: {
    variant: {
      primary: `${btn} bg-[linear-gradient(135deg,var(--brand),var(--brand2))] text-white dark:text-bg shadow-[0_1px_2px_rgba(15,23,42,0.16),0_3px_10px_rgba(79,70,229,0.24)] hover:brightness-[1.06] hover:shadow-[0_2px_4px_rgba(15,23,42,0.16),0_7px_18px_rgba(79,70,229,0.3)]`,
      ghost: `${btn} bg-card text-ink shadow-[inset_0_0_0_1px_var(--hair),0_1px_2px_rgba(15,23,42,0.04)] hover:bg-tint hover:shadow-[inset_0_0_0_1px_var(--hair2),0_3px_9px_rgba(15,23,42,0.07)]`,
      danger: `${btn} bg-card text-bad shadow-[inset_0_0_0_1px_var(--badline)] hover:bg-badsoft`,
      pill,
      urgent: `${pill} text-bad aria-pressed:bg-badsoft aria-pressed:text-bad`,
      link: 'inline-flex min-h-6 min-w-6 items-center',
      eyebrow:
        'inline-flex items-center gap-[5px] pb-[5px] font-mono text-eyebrow font-semibold tracking-[0.09em] text-ink uppercase transition-[color] duration-150 ease-[ease] hover:text-brand print:hidden',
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
