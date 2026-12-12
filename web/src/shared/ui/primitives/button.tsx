import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/cn'

export const buttonVariants = cva('', {
  variants: {
    variant: {
      primary: 'tf-btn tf-btn--primary',
      secondary: 'tf-btn tf-btn--secondary',
      outline: 'tf-btn tf-btn--outline',
      ghost: 'tf-btn tf-btn--ghost',
      inverse: 'tf-btn tf-btn--ghost',
      hero: 'tf-btn tf-btn--primary',
      destructive: 'tf-btn tf-btn--destructive',
      danger: 'tf-btn tf-btn--danger',
      link: 'tf-btn tf-btn--link min-h-6 min-w-6',
      pill: 'tf-chip',
      urgent: 'tf-chip tf-chip--urgent',
      waiting: 'tf-chip tf-chip--waiting',
      eyebrow:
        'inline-flex min-h-8 items-center gap-1.5 self-start rounded-ctl text-13 font-semibold text-foreground transition-[color] duration-(--duration-eyebrow) ease-[ease] hover:text-primary pointer-coarse:min-h-11 max-[639px]:min-h-11 min-[821px]:hidden print:hidden',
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
