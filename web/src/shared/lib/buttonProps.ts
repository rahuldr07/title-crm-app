export type Gate = { disabled?: false | undefined; why?: string | undefined } | { disabled: boolean; why: string }

export function disabledWithWhy(
  disabled: boolean | undefined,
  why: string | undefined,
  id: string,
): { disabled?: true; 'aria-describedby'?: string } {
  if (!disabled) return {}
  if (!why) throw new Error('A disabled control says why')
  return { disabled: true, 'aria-describedby': `${id}-why` }
}

export function blockedBy(...reasons: (string | false | null | undefined)[]): Gate {
  const why = reasons.find((r): r is string => typeof r === 'string' && r !== '')
  return why ? { disabled: true, why } : {}
}
