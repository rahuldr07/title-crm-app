import type { Person } from '@/data/types'
import { can } from '@/domain/auth/permissions'
import { CLIENT_CAPABILITY } from '@/domain/company/clients'

export const isPaletteKey = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'

export const onApple = (platform: string) => /mac|iphone|ipad|ipod/i.test(platform)

export const searchScope = (person: Person | undefined) =>
  can(person, CLIENT_CAPABILITY) ? 'pages, orders, people and clients' : 'pages, orders and people'
