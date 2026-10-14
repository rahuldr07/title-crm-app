export type ScreenChoice = { kind: 'server' } | { kind: 'seed' } | { kind: 'loading' } | { kind: 'refused'; needs: string[] }

export function screenChoice(input: { authority: 'server' | 'seed'; held: readonly string[]; needs: readonly string[]; connected: boolean }): ScreenChoice {
  if (input.authority !== 'server') return { kind: 'seed' }
  const missing = input.needs.filter((c) => !input.held.includes(c))
  if (missing.length) return { kind: 'refused', needs: missing }
  return input.connected ? { kind: 'server' } : { kind: 'loading' }
}
