import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({ extend: { theme: { shadow: ['xs', 'sm', 'md', 'lg', 'xl', 'ring', 'float', 'modal'], radius: ['ctl', 'card', 'sheet', 'dialog'], text: ['xs', '13', 'sm', '15', 'base', 'lg', 'xl', 'page', 'title', 'fig'] } } })

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))
