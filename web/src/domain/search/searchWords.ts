import { SEP } from '@/domain/orders/facetSep'
import { FACET_KEY } from '@/domain/orders/ordersQuery'
import { FILLER, words } from '@/shared/lib/words'
import { istDay } from '@/shared/lib/ist'
import { MONTHS, parseIso } from '@/shared/lib/format'

type ChipKey = 'rush' | 'late' | 'due' | 'received' | 'mine' | 'unassigned' | 'holder' | 'stage'

export interface Chip {
  key: ChipKey
  label: string
  source: string
}

interface WordFilters {
  rush?: true
  due?: 'late' | 'today' | 'tomorrow'
  received?: 'yesterday' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
  with?: 'me' | 'nobody'
  holder?: string
  stage?: readonly string[]
}

export interface Reading {
  text: string
  q: string
  rest: string
  chips: readonly Chip[]
  filters: WordFilters
  sensitive: boolean
}

export interface StageWord {
  key: string
  code: string
  name: string
}

const SENSITIVE: ReadonlySet<string> = new Set('salary pay payslip ctc bank ifsc pan aadhaar uan esic passport'.split(' '))

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

const kept = (text: string): string => words(text).filter((w) => !FILLER.has(w) && !SENSITIVE.has(w)).join(' ')

const dayLabel = (d: Date): string => `${WEEKDAY[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`

const named = (stages: readonly StageWord[], typed: string): StageWord[] => (typed.length < 2 ? [] : stages.filter((s) => s.name.toLowerCase().startsWith(typed)))

export function receivedOn(word: NonNullable<WordFilters['received']>, today: Date): Date {
  const day = parseIso(istDay(today))
  const back = word === 'yesterday' ? 1 : (day.getDay() - DAYS.indexOf(word) + 7) % 7 || 7
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - back)
}

export function readWords(text: string, stages: readonly StageWord[], today: Date): Reading {
  let left = ` ${text.toLowerCase()} `
  const chips: Chip[] = []
  const filters: WordFilters = {}
  const take = (re: RegExp, read: (m: RegExpExecArray) => (Omit<Chip, 'source'> & { took?: string }) | null): void => {
    for (const m of left.matchAll(re)) {
      const chip = read(m)
      if (!chip) continue
      const took = chip.took ?? m[0]
      chips.push({ key: chip.key, label: chip.label, source: took.trim() })
      left = `${left.slice(0, m.index)} ${left.slice(m.index + took.length)}`
      return
    }
  }
  take(/(?:^|\s)@([a-z]+)\b/g, (m) => {
    const name = m[1] ?? ''
    filters.holder = name
    return { key: 'holder', label: `With ${cap(name)}` }
  })
  take(/\b(?:rush|urgent)\b/g, () => {
    filters.rush = true
    return { key: 'rush', label: 'Rush' }
  })
  take(/\b(?:late|overdue)\b/g, () => {
    filters.due = 'late'
    return { key: 'late', label: 'Late' }
  })
  take(/\b(?:due )?(today|tomorrow)\b/g, (m) => {
    if (filters.due) return null
    filters.due = m[1] === 'today' ? 'today' : 'tomorrow'
    return { key: 'due', label: `Due ${m[1]}` }
  })
  take(/\byesterday\b/g, () => {
    filters.received = 'yesterday'
    return { key: 'received', label: `Received ${dayLabel(receivedOn('yesterday', today))}` }
  })
  take(/\blast (sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?\b/g, (m) => {
    const word = m[1] as (typeof DAYS)[number]
    filters.received = word
    return { key: 'received', label: `Received ${dayLabel(receivedOn(word, today))}` }
  })
  take(/\b(?:my orders|my work|mine)\b/g, () => {
    filters.with = 'me'
    return { key: 'mine', label: 'Mine' }
  })
  take(/\b(?:unassigned|nobody on it)\b/g, () => {
    filters.with = 'nobody'
    return { key: 'unassigned', label: 'Unassigned' }
  })
  take(/\bin (?=([a-z0-9]+(?: [a-z0-9]+)*))/g, (m) => {
    const typed = (m[1] ?? '').split(' ')
    for (let n = typed.length; n > 0; n--) {
      const phrase = typed.slice(0, n).join(' ')
      const found = named(stages, phrase)
      if (!found.length) continue
      filters.stage = found.map((s) => s.code)
      return { key: 'stage', label: `In ${found.length === 1 ? found[0]?.name : cap(phrase)}`, took: `in ${phrase}` }
    }
    return null
  })
  return { text, q: kept(text), rest: kept(left), chips, filters, sensitive: words(text).some((w) => SENSITIVE.has(w)) }
}

export const withoutChip = (text: string, chip: Chip): string => text.replace(new RegExp(`(^|\\s)${chip.source.replace(/\s+/g, '\\s+')}(?=\\s|$)`, 'i'), ' ').replace(/\s+/g, ' ').trim()

export function ordersAddress(r: Reading, stages: readonly StageWord[], holder?: string): { search: Record<string, string>; left: Chip[] } {
  const search: Record<string, string> = { pill: 'all', scope: 'all' }
  const left: Chip[] = []
  const q = r.chips.length ? r.rest : r.q
  if (q) search.q = q
  for (const c of r.chips) {
    const set = (key: keyof typeof FACET_KEY, value: string | undefined): void => {
      if (value) search[FACET_KEY[key]] = value
      else left.push(c)
    }
    if (c.key === 'rush') set('tier', 'rush')
    else if (c.key === 'late') set('due', 'late')
    else if (c.key === 'due') set('due', r.filters.due === 'today' ? 'today' : undefined)
    else if (c.key === 'mine') set('with', 'me')
    else if (c.key === 'unassigned') set('with', 'nobody')
    else if (c.key === 'holder') set('with', holder)
    else if (c.key === 'stage') set('stage', stages.filter((s) => r.filters.stage?.includes(s.code)).map((s) => s.key).join(SEP))
    else left.push(c)
  }
  return { search, left }
}
