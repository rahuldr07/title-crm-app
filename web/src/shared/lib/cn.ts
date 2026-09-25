import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({ extend: { theme: { text: ['mini', 'eyebrow', 'label', 'small', 'body', 'h3', 'h2'] } } })

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))
