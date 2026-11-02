export interface Opt<T extends string> {
  v: T
  label: string
  group?: string
  desc?: string
  meta?: string
  disabled?: string
  short?: string
}

export function filterOpts<T extends string, O extends Opt<T> = Opt<T>>(opts: O[], q: string): O[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return opts
  return opts.filter((o) => `${o.label} ${o.group ?? ''} ${o.desc ?? ''}`.toLowerCase().includes(needle))
}

export function step<T extends string>(opts: Opt<T>[], from: number, by: 1 | -1): number {
  if (!opts.length) return -1
  let i = from
  for (let n = 0; n < opts.length; n++) {
    i = (i + by + opts.length) % opts.length
    if (!opts[i]!.disabled) return i
  }
  return from
}

export function summarise<T extends string>(opts: Opt<T>[], chosen: T[]): string {
  const names = chosen.map((v) => {
    const o = opts.find((x) => x.v === v)
    return o?.short ?? o?.label ?? v
  })
  return names.length > 1 ? `${names[0]} +${names.length - 1}` : (names[0] ?? '')
}

export const needsSearch = (count: number) => count > 8
