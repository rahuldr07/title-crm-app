export type Place = 'office' | 'home'

export const PLACES: readonly (readonly [Place, string])[] = [
  ['office', 'Office'],
  ['home', 'Home'],
]

export const placeName = (p: Place): string => (p === 'home' ? 'Home' : 'Office')

export const otherPlace = (p: Place): Place => (p === 'home' ? 'office' : 'home')

export const homeInMonth = (days: Readonly<Record<string, Place>> | undefined, month: string): number =>
  Object.entries(days ?? {}).filter(([day, place]) => place === 'home' && day.startsWith(month)).length
