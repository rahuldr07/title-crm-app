import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/cn'

const chip =
  'inline-flex items-center gap-1.5 rounded-full px-[9px] py-[3px] text-label font-semibold whitespace-nowrap in-[.cell]:whitespace-normal max-[561px]:whitespace-normal before:size-1.5 before:flex-none before:rounded-full before:bg-current'

const due = 'inline-flex flex-col items-start gap-px font-mono text-small leading-[1.35] font-semibold'

const variants = cva('', {
  variants: {
    variant: {
      n: `${chip} bg-tint2 text-ink`,
      b: `${chip} bg-brandsoft text-brand`,
      v: `${chip} bg-oksoft text-ok in-[.cell]:text-body`,
      r: `${chip} bg-warnsoft text-warn in-[.card_.ch]:flex in-[.card_.ch]:gap-2 in-[.hd]:flex in-[.hd]:gap-[9px]`,
      d: `${chip} bg-badsoft text-bad`,
      late: `${due} text-bad`,
      soon: `${due} text-warn`,
      ok: `${due} text-ok`,
    },
    plain: { true: 'before:hidden' },
  },
})

export function Badge({ className, variant, plain, ...props }: ComponentProps<'span'> & VariantProps<typeof variants>) {
  return <span className={cn(variants({ variant, plain }), className)} {...props} />
}
