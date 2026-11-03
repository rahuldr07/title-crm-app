import type { County } from '@/data/types'

export const countyKey = (c: Pick<County, 'n' | 'st'>): string => `${c.st}|${c.n}`

export const countyOptions = (counties: readonly County[]) =>
  [...counties]
    .sort((a, b) => a.st.localeCompare(b.st) || a.n.localeCompare(b.n))
    .map((c) => ({ v: countyKey(c), label: c.n, group: c.st }))
