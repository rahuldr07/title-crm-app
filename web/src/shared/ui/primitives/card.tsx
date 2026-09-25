import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-[13px] border border-hair bg-card shadow-sh1', className)} {...props} />
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-wrap items-center gap-[11px] border-b border-hair px-5 py-[15px]', className)}
      {...props}
    />
  )
}

export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={cn('m-0 text-lead font-semibold', className)} {...props} />
}

export function CardAction({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('ml-auto flex items-center gap-2', className)} {...props} />
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-[21px] py-[19px]', className)} {...props} />
}

export function CardDescription({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('mb-2.5 text-eyebrow font-bold tracking-[0.09em] text-ink uppercase', className)}
      {...props}
    />
  )
}
