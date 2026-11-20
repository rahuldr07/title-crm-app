import type { FeedEvent } from './activityFeed'

const QUIET = / (started|paused)$|^Note added$|^Cost added$/

export interface Returned {
  by: string
  text: string
}

export function returnedNote(events: readonly FeedEvent[], here: string, checker: string | null): Returned | null {
  const last = [...events].reverse().find((e) => !QUIET.test(e.what))
  if (!last || !checker) return null
  const parts = last.detail.split(' · ')
  const moved = last.what === `Moved to ${here}` && parts[0] === `from ${checker}`
  const edited = last.what === 'Stage edited' && parts[0] === here
  const text = parts.slice(1).join(' · ')
  return (moved || edited) && text ? { by: last.by, text } : null
}
