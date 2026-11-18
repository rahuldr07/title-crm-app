import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/cn'

const pill =
  'flex items-center gap-2 rounded-md px-3 py-1.5 pointer-coarse:min-h-11 max-[639px]:min-h-11 text-13 font-medium text-foreground transition-[background,color] duration-130 ease-[ease] hover:bg-background aria-pressed:font-bold in-data-[look=classic]:aria-pressed:bg-tone-brand-soft in-data-[look=classic]:aria-pressed:text-primary in-data-[look=classic]:aria-pressed:inset-ring in-data-[look=classic]:aria-pressed:inset-ring-primary not-in-data-[look=classic]:aria-pressed:bg-primary not-in-data-[look=classic]:aria-pressed:text-primary-foreground not-in-data-[look=classic]:aria-pressed:hover:bg-primary'

export const buttonVariants = cva('', {
  variants: {
    variant: {
      primary: 'tf-btn tf-btn--primary',
      secondary: 'tf-btn tf-btn--secondary',
      outline: 'tf-btn tf-btn--outline',
      ghost: 'tf-btn tf-btn--ghost',
      inverse: 'tf-btn tf-btn--ghost-inverse',
      hero: 'tf-btn tf-btn--on-hero',
      destructive: 'tf-btn tf-btn--destructive',
      link: 'tf-btn tf-btn--link min-h-6 min-w-6',
      pill,
      urgent: `${pill} text-destructive-strong in-data-[look=classic]:aria-pressed:bg-tone-danger-soft in-data-[look=classic]:aria-pressed:text-destructive-strong`,
      waiting: `${pill} text-warning-strong`,
      eyebrow:
        'inline-flex min-h-8 items-center gap-1.5 self-start rounded-md text-13 font-semibold text-foreground transition-[color] duration-150 ease-[ease] hover:text-primary pointer-coarse:min-h-11 max-[639px]:min-h-11 min-[821px]:hidden print:hidden',
    },
    size: {
      sm: 'tf-btn--sm',
      md: '',
      lg: 'tf-btn--lg',
      icon: 'tf-btn--icon',
    },
  },
})

export function Button({
  className,
  variant,
  size,
  busy,
  type = 'button',
  onClick,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { busy?: boolean }) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size: variant === 'pill' || variant === 'urgent' || variant === 'waiting' || variant === 'eyebrow' ? null : (size ?? 'md') }), className)}
      aria-busy={busy || undefined}
      onClick={(e) => (busy ? e.preventDefault() : onClick?.(e))}
      {...props}
    />
  )
}
