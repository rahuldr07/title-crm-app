export const FILLER: ReadonlySet<string> = new Set('where do i how to the a an for can is of on at and with from that this me please find show get order orders'.split(' '))

export const words = (text: string): string[] => text.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)

export const startsWord = (text: string, word: string): boolean => words(text).some((w) => w.startsWith(word))

export const strengthOf = (title: string, typed: readonly string[]): number =>
  words(title)[0]?.startsWith(typed[0] ?? '') ? 3 : typed.every((w) => startsWord(title, w)) ? 2 : 1

export const bare = (text: string): string => words(text).join('')

export const digits = (text: string): string => text.replace(/[^0-9]+/g, '')

function edits(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let corner = row[0] ?? 0
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = row[j] ?? 0
      row[j] = Math.min(above + 1, (row[j - 1] ?? 0) + 1, corner + (a[i - 1] === b[j - 1] ? 0 : 1))
      corner = above
    }
  }
  return row[b.length] ?? 0
}

export const canJudge = (word: string): boolean => !/[0-9]/.test(word) && word.replace(/[^\p{L}]/gu, '').length >= 4

export function closest(word: string, texts: Iterable<string>): string | null {
  if (!canJudge(word)) return null
  let best: string | null = null
  let near = word.length >= 7 ? 3 : 2
  for (const text of texts)
    for (const other of words(text)) {
      const gap = edits(word, other)
      if (gap < near) {
        best = other
        near = gap
      }
    }
  return best
}
