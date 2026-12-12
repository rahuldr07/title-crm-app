export type Box = readonly [number, number, number, number]

export interface DocPage {
  id: string
  number: number
  ratio: number
  image: string | null
  thumb: string | null
  scanned: boolean
  lines: readonly { t: string; b: Box }[]
}

export interface Doc {
  id: string
  tab: string
  tag: string
  kind: 'form' | 'email' | 'other'
  pages: readonly DocPage[]
  text: readonly string[]
  download: { href: string; name: string } | null
  note: string | null
}

export interface DocSet {
  docs: readonly Doc[]
  files: readonly { href: string; name: string }[]
}

export interface Target {
  key: string
  label: string
  document: string
  page: number | null
  box: Box | null
  line: number | null
}

export const zoomed = (z: number, step: -1 | 1): number => Math.min(2, Math.max(0.7, Math.round((z + 0.15 * step) * 100) / 100))

export function sayWhere(t: Target | null, set: DocSet): string {
  if (!t) return 'Point at any detail to see where it was read.'
  const doc = set.docs.find((d) => d.id === t.document)
  if (!doc) return `${t.label} is not on the form or in the email.`
  if (doc.kind === 'email') return `${t.label} was read from the email.`
  const page = doc.pages.find((p) => p.number === t.page)
  const mark = t.box || !page ? '' : page.scanned ? ' (the exact line cannot be marked on a scanned page)' : ' (the exact line could not be marked)'
  return `${t.label} was read from the ${doc.tab.toLowerCase()}${t.page ? `, page ${t.page}` : ''}${mark}.`
}

export function tagOf(t: Target | null, set: DocSet | null): string | null {
  const doc = t && set?.docs.find((x) => x.id === t.document)
  if (!t || !doc) return null
  return doc.kind === 'email' ? doc.tag : `${doc.tag}${t.page ? ` p.${t.page}` : ''}`
}

export const DOCK_ROOM = { panelPx: 280, readablePx: 450, reviewRem: 29, listRem: 16, railRem: 52 } as const

interface DocsKept {
  width: number
  closed: boolean
  list: boolean | null
}

const keptKey = (personId: string) => `titlecrm.docs.${personId}`
const keptNow = new Map<string, DocsKept>()

export function docsKept(personId: string): DocsKept {
  const held = keptNow.get(personId)
  if (held) return held
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(keptKey(personId)) ?? '{}')
    const { width, closed, list } = (raw ?? {}) as Partial<DocsKept>
    return {
      width: typeof width === 'number' && width > 0 && width <= 0.7 ? width : 0.45,
      closed: closed === true,
      list: typeof list === 'boolean' ? list : null,
    }
  } catch {
    return { width: 0.45, closed: false, list: null }
  }
}

export function keepDocs(personId: string, change: Partial<DocsKept>) {
  const next = { ...docsKept(personId), ...change }
  keptNow.set(personId, next)
  try {
    localStorage.setItem(keptKey(personId), JSON.stringify(next))
  } catch {
    return
  }
}
