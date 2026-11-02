import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/cn'

const pill =
  'pill flex items-center gap-2 rounded-md px-3 py-1.5 text-small font-medium text-foreground transition-[background,color] duration-130 ease-[ease] hover:bg-bg aria-pressed:bg-brandsoft aria-pressed:font-semibold aria-pressed:text-brand'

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
      urgent: `${pill} text-bad aria-pressed:bg-badsoft aria-pressed:text-bad`,
      eyebrow:
        'inline-flex items-center gap-1 pb-1 font-mono text-eyebrow font-semibold tracking-[0.09em] text-foreground uppercase transition-[color] duration-150 ease-[ease] hover:text-brand print:hidden',
    },
    size: {
      sm: 'tf-btn--sm',
      md: 'tf-btn--md',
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
      className={cn(buttonVariants({ variant, size: variant === 'pill' || variant === 'urgent' || variant === 'eyebrow' ? null : (size ?? 'md') }), className)}
      aria-busy={busy || undefined}
      onClick={(e) => (busy ? e.preventDefault() : onClick?.(e))}
      {...props}
    />
  )
}
