import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({ extend: { theme: { shadow: ['xs', 'sm', 'md', 'lg', 'xl', 'ring'], text: ['xs', '13', 'sm', 'base', 'lg', 'xl', '3xl', 'display', 'page'] } } })

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))
