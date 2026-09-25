import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({ extend: { theme: { text: ['eyebrow', 'label', 'small', 'body'] } } })

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))
