import type { ComponentProps } from 'react'
import { DayPicker } from 'react-day-picker'

const cell = 'inline-flex size-10 max-sm:size-11 pointer-coarse:size-11 items-center justify-center rounded-full tabular-nums'

const step = `${cell} text-foreground hover:bg-(--state) disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`

export function Calendar(props: ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      data-slot="calendar"
      className="mx-auto w-fit p-1"
      classNames={{
        months: 'relative',
        nav: 'absolute inset-x-0 top-0 flex justify-between',
        button_previous: step,
        button_next: step,
        chevron: 'size-4 fill-current',
        month_caption: 'flex h-10 items-center justify-center font-semibold',
        month_grid: 'mt-1 border-collapse',
        weekday: 'size-10 max-sm:size-11 pointer-coarse:size-11 text-xs font-semibold text-ink2',
        day: 'p-0 text-center',
        day_button: `${cell} text-sm hover:bg-(--state)`,
        today: '[&>button]:font-semibold [&>button]:inset-ring-2 [&>button]:inset-ring-control',
        selected: '[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-primary-foreground [&>button]:hover:bg-primary',
        disabled: '[&>button]:cursor-default [&>button]:line-through [&>button]:opacity-40 [&>button]:hover:bg-transparent',
      }}
      {...props}
    />
  )
}
