import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export const control =
  'w-full rounded-[9px] border border-hair bg-tint px-[11px] py-[7px] text-body transition-[border-color,box-shadow,background] duration-150 focus:border-brand focus:bg-white focus:shadow-[0_0_0_3px_var(--brandsoft)] focus:outline-none in-[.fbar]:w-auto in-[.fbar]:min-w-[170px] max-[820px]:in-[.fbar]:min-w-0 max-[820px]:in-[.fbar]:flex-[1_1_190px] max-[560px]:in-[.fbar]:basis-full'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        control,
        '[&[readonly]]:cursor-default [&[readonly]]:border-dashed [&[readonly]]:bg-tint2 in-[.si-inp]:h-[50px] in-[.si-inp]:border-(--si-line) in-[.si-inp]:bg-card in-[.si-inp]:px-12 in-[.si-inp]:py-0 in-[.si-inp]:focus:border-(--si-teal) in-[.si-inp]:focus:bg-card in-[.si-inp]:focus:shadow-[0_0_0_3px_var(--si-ring)]',
        className,
      )}
      {...props}
    />
  )
}
