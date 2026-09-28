export const nextId = (prefix: string, taken: readonly string[], width = 0): string =>
  prefix +
  String(taken.reduce((max, id) => (id.startsWith(prefix) ? Math.max(max, Number(id.slice(prefix.length)) || 0) : max), 0) + 1).padStart(width, '0')
