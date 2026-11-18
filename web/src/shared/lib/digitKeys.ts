export const digitKey = <T extends string>(key: string, values: readonly T[]): T | null =>
  /^[1-9]$/.test(key) ? (values.find((v) => v === key) ?? null) : null
