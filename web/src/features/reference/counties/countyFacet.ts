import type { County } from '@/data/types'

export const countyKey = (c: Pick<County, 'n' | 'st'>): string => `${c.st}|${c.n}`
