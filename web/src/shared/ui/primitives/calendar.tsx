import type { ComponentProps } from 'react'
import { DayPicker } from 'react-day-picker'

const cell = 'inline-flex size-9 items-center justify-center rounded-md tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary'

const step = `${cell} text-foreground hover:bg-muted disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`

export function Calendar(props: ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      data-slot="calendar"
      className="p-3"
      classNames={{
        months: 'relative',
        nav: 'absolute inset-x-0 top-0 flex justify-between',
        button_previous: step,
        button_next: step,
        chevron: 'size-4 fill-current',
        month_caption: 'flex h-9 items-center justify-center font-semibold',
        month_grid: 'mt-2 border-collapse',
        weekday: 'size-9 text-13 font-medium',
        day: 'p-0 text-center',
        day_button: `${cell} hover:bg-muted`,
        today: '[&>button]:inset-ring [&>button]:inset-ring-primary',
        selected: '[&>button]:bg-primary [&>button]:font-semibold [&>button]:text-white dark:[&>button]:text-background [&>button]:hover:bg-primary',
        disabled: '[&>button]:cursor-default [&>button]:line-through [&>button]:opacity-40 [&>button]:hover:bg-transparent',
      }}
      {...props}
    />
  )
}
