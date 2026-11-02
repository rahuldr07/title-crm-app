export function filterSummary(shown: number, total: number, noun: string, parts: string[]): string {
  const tail = parts.length ? ` ${parts.join(', ')}` : ''
  if (shown === 0) return `No ${noun}${tail}.${parts.length ? ' Take a filter off to see more.' : ''}`
  return `Showing ${shown} of ${total} ${noun}${tail}.`
}
