import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({ extend: { theme: { shadow: ['sh1', 'sh2', 'ring'], text: ['mini', 'eyebrow', 'label', 'small', 'body', 'lead', 'h3', 'h2', 'h1', 'display'] } } })

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))
