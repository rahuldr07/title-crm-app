import { webHref } from '@/shared/lib/format'
import type { CountyLink } from '@/data/types'

export const NOTIFY: readonly (readonly [string, string])[] = [
  ['admins', 'Company admins'],
  ['leads', 'Admins and department leads'],
  ['everyone', 'Everyone'],
]

export const notifyText = (notify: string): string =>
  NOTIFY.find(([k]) => k === notify)?.[1].toLowerCase() ?? notify

export const everyText = (days: number): string => (days === 1 ? 'day' : `${days} days`)

export const checkHref = (l: Pick<CountyLink, 'u' | 's'>, server: boolean): string | null => (server || l.s === 'ok' ? null : webHref(l.u))
