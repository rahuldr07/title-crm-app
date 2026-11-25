import { PRODUCTS } from '@/data/catalog'
import type { Order } from '@/data/types'
import { currentClients } from '@/domain/company/clients'
import { seedDrafts } from '@/domain/intake/seedDrafts'
import { now } from '@/shared/lib/clock'
import { partiesOf } from '@/domain/orders/orders'
import { bare, canJudge, closest, digits, startsWord, words } from '@/shared/lib/words'

const FEWEST_DIGITS = 4
const SHORTEST_WORD = 2
const MOST_WORDS = 8
const MOST_WHYS = 2
const LONGEST_WHY = 120

const EXACT = 5
const IDENTIFIER = 4

export interface Why {
  field: string
  value: string
}

export const searchWords = (text: string): string[] => [...new Set(words(text).filter((w) => w.length >= SHORTEST_WORD))].slice(0, MOST_WORDS)

let lenders: Map<string, string> | null = null

const lenderOf = (id: string): string | undefined => {
  lenders ??= new Map(seedDrafts(now()).flatMap((d) => (d.order_number && d.lender ? [[d.order_number, d.lender] as const] : [])))
  return lenders.get(id)
}

const parties = (names?: string): string[] => (names ?? '').split(/\s*;\s*/).filter(Boolean)

const productOf = (o: Order): { name: string; code: string } | undefined => {
  const p = PRODUCTS.find((x) => x.id === o.pr)
  return p ? { name: p.n, code: p.id } : undefined
}

export const near = (text: string | undefined, word: string, fuzzy: boolean): boolean => !!text && (fuzzy && canJudge(word) ? closest(word, [text]) !== null : startsWord(text, word))

const factsOf = (o: Order): { buyer: string; parcel: string } => {
  const p = partiesOf(o)
  return { buyer: p.borrower, parcel: p.parcel }
}

const plain = (n: string): string => n.replace(/^0+/, '')

const sameNumber = (o: Order, text: string): boolean => digits(text).length >= FEWEST_DIGITS && plain(digits(text)) !== '' && plain(digits(o.id)) === plain(digits(text))

const identifies = (o: Order, text: string): boolean => digits(text).length >= FEWEST_DIGITS && ([o.id, factsOf(o).parcel, o.ref].some((v) => v && bare(v).includes(bare(text))) || sameNumber(o, text))

const clientHolds = (o: Order, word: string, fuzzy: boolean): boolean => {
  const c = currentClients().find((x) => x.n === o.cl)
  return near(c?.n ?? o.cl, word, fuzzy) || bare(c?.dn ?? '').startsWith(bare(word))
}

const holds = (o: Order, word: string, fuzzy: boolean): boolean => {
  const product = productOf(o)
  return (
    [o.prop, ...parties(factsOf(o).buyer), ...parties(o.seller), lenderOf(o.id), o.co].some((t) => near(t, word, fuzzy)) ||
    startsWord(o.instr ?? '', word) ||
    (!!product && (startsWord(product.name, word) || startsWord(product.code, word))) ||
    (/^[0-9]+$/.test(word) && word.length >= FEWEST_DIGITS && bare(o.id).includes(word)) ||
    (!!o.co && o.st.toUpperCase() === word.toUpperCase()) ||
    clientHolds(o, word, fuzzy)
  )
}

export const holdsOrder = (o: Order, ws: readonly string[], text: string, fuzzy = false): boolean => identifies(o, text) || (ws.length > 0 && ws.every((w) => holds(o, w, fuzzy)))

export const matchesQuery = (o: Order, query: string): boolean => {
  const ws = searchWords(query)
  return !ws.length || holdsOrder(o, ws, query)
}

export const orderStrength = (o: Order, text: string): number => (bare(o.id) === bare(text) || sameNumber(o, text) ? EXACT : identifies(o, text) ? IDENTIFIER : 1)

export function whyOf(o: Order, strength: number, ws: readonly string[], text: string, fuzzy: boolean): Why[] {
  const found = new Map<string, string>()
  if (strength === IDENTIFIER) {
    const typed = bare(text)
    for (const [field, value] of [['number', o.id], ['parcel', factsOf(o).parcel], ['client_file_number', o.ref]] as const) {
      if (value && bare(value).includes(typed)) {
        found.set(field, value)
        break
      }
    }
  }
  const product = productOf(o)
  const fields: [string, (string | undefined)[]][] = [
    ['client_file_number', [o.ref]],
    ['buyer', parties(factsOf(o).buyer)],
    ['seller', parties(o.seller)],
    ['parcel', [factsOf(o).parcel]],
    ['lender', [lenderOf(o.id)]],
    ['county', [o.co]],
    ['product', [product?.name]],
    ['instructions', [o.instr]],
  ]
  for (const word of ws) {
    if (found.size >= MOST_WHYS) break
    for (const [field, texts] of fields) {
      const hits = texts.filter((t): t is string => !!t && (startsWord(t, word) || near(t, word, fuzzy)))
      if (!hits.length) continue
      if (!found.has(field)) found.set(field, hits.join(', ').slice(0, LONGEST_WHY))
      break
    }
  }
  return [...found].slice(0, MOST_WHYS).map(([field, value]) => ({ field, value }))
}
