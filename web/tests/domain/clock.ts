let held: (() => Date) | null = null

export const heldClock = (): Date | null => held?.() ?? null

export const setClock = (at: () => Date): void => {
  held = at
}

export const resetClock = (): void => {
  held = null
}
