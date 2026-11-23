import { z } from 'zod/mini'
import { clockIn, GROUP_MAX, isMuted, presenceSentence, TITLE_MAX, type Conversation, type Zone } from '@/domain/chat/chat'
import type { ChatSource } from '@/domain/chat/source'
import { toIst, TZ2 } from '@/shared/lib/format'
import type { ListOpt } from '@/shared/ui/Combobox'
import { dayLabel } from './chatText'

const title = z.string().check(z.trim(), z.minLength(1, 'Give the group a name.'), z.maxLength(TITLE_MAX, `A group name is 1 to ${TITLE_MAX} characters.`))

const people = (min: string, max: number) =>
  z.array(z.string()).check(z.minLength(1, min), z.maxLength(max, `A group holds at most ${GROUP_MAX} people, you included.`))

export const directSchema = z.object({ who: z.string().check(z.minLength(1, 'Choose who to message.')) })

export const groupSchema = z.object({
  title,
  members: people('Add at least one person besides you.', GROUP_MAX - 1),
  whoAdds: z.enum(['owners', 'anyone']),
})

export const renameSchema = z.object({ title })

export const addSchema = (room: number) => z.object({ members: people('Choose at least one person to add.', room) })

export function personOpts(source: ChatSource, zone: Zone, skip: readonly string[] = []): ListOpt<string>[] {
  return source
    .people()
    .filter((id) => !skip.includes(id))
    .map((id) => {
      const name = source.name(id)
      const p = source.presence(id)
      return { v: id, label: name, avatar: name, ...(p ? { desc: presenceSentence(p, zone) } : {}) }
    })
    .sort((a, b) => a.label.localeCompare(b.label))
}

export const FOREVER = new Date(Date.UTC(9999, 11, 31))

export function tomorrow(at: Date, zone: Zone): Date {
  const wall = zone === TZ2 ? toIst(at) : at
  const shift = wall.getTime() - at.getTime()
  return new Date(new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + 1).getTime() - shift)
}

export function muteLine(c: Conversation, at: Date, zone: Zone): string {
  if (!c.mutedUntil || !isMuted(c, at)) return 'Not muted. Direct messages and mentions count in the badge and can pop up.'
  if (c.mutedUntil.getTime() >= FOREVER.getTime()) return 'Muted until you turn it back on. Mentions still count in the badge.'
  const day = dayLabel(c.mutedUntil, at, zone)
  return `Muted until ${day === 'Today' ? '' : `${day} `}${clockIn(c.mutedUntil, zone)}. Mentions still count in the badge.`
}
