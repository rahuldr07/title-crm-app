export const FILLER: ReadonlySet<string> = new Set('where do i how to the a an for can is of on at and with from that this me please find show get order orders'.split(' '))

export const words = (text: string): string[] => text.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)

export const startsWord = (text: string, word: string): boolean => words(text).some((w) => w.startsWith(word))

export const strengthOf = (title: string, typed: readonly string[]): number =>
  words(title)[0]?.startsWith(typed[0] ?? '') ? 3 : typed.every((w) => startsWord(title, w)) ? 2 : 1
