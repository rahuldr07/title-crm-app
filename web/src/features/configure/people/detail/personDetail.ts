import type { QcEntry } from '@/data/quality'
import type { ChipKind, Person } from '@/data/types'
import { recordSteps } from '@/domain/people/onboarding'
import { AVAIL } from '@/data/people'
import { labelOf } from '@/shared/lib/format'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { ASK_ADMIN, capWords } from '@/domain/auth/capWords'

export type CheckKind = 'all' | 'defect'

export const CHECK_TITLE: Record<CheckKind, string> = {
  all: 'Every check on their work',
  defect: 'Scored 3 or below',
}

export const maskTail = (v: string | undefined) => (v ? `•••• ${v.replace(/\s/g, '').slice(-4)}` : '')

export const checksOf = (kind: CheckKind, rated: QcEntry[]): QcEntry[] => (kind === 'defect' ? rated.filter((x) => x.defect) : rated)

export interface PersonAccess {
  personal: boolean
  performance: boolean
  time: boolean
  edit: boolean
}

const PERSON_TABS = ['Work', 'Quality', 'Time', 'Overview', 'Access'] as const
export type PersonTab = (typeof PERSON_TABS)[number]

export const tabsFor = (access: PersonAccess): PersonTab[] =>
  PERSON_TABS.filter((t) => (t === 'Work' || t === 'Quality' ? access.performance : t === 'Time' ? access.time : t === 'Overview' ? access.personal : access.edit))

const WORK_MANAGER = 'assign'

export const personAccess = (
  viewerId: string,
  personId: string,
  can: (capability: string) => boolean,
): PersonAccess => ({
  personal: viewerId === personId || can(STAFF_CAPABILITY),
  performance: viewerId === personId || can(STAFF_CAPABILITY) || can(WORK_MANAGER),
  time: viewerId === personId || can(STAFF_CAPABILITY) || can('all'),
  edit: can(STAFF_CAPABILITY),
})

const withheld = (what: string) => `${what} are shown only to people with permission to ${capWords(STAFF_CAPABILITY)}. ${ASK_ADMIN}`

export const STATUTORY_WITHHELD = withheld('Statutory identifiers and bank details')
export const PERFORMANCE_WITHHELD = `Quality scores, defects and stage timings are a personal record, shown to the person themselves and to people with permission to ${capWords(STAFF_CAPABILITY)} or to ${capWords(WORK_MANAGER)}. ${ASK_ADMIN}`

export const contactRows = (
  person: Pick<Person, 'mob' | 'e' | 'addr'>,
  personal: boolean,
): [string, string][] =>
  (
    [
      ...(personal ? [['Mobile', person.mob] as [string, string]] : []),
      ['Email', person.e],
      ...(personal ? [['Address', person.addr] as [string, string]] : []),
    ] as [string, string][]
  ).filter((r) => r[1])

export type EmergencyView = { kind: 'withheld' } | { kind: 'none' } | { kind: 'known'; emg: Person['emg'] }

export const emergencyView = (person: Pick<Person, 'emg'>, personal: boolean): EmergencyView =>
  !personal ? { kind: 'withheld' } : person.emg?.n ? { kind: 'known', emg: person.emg } : { kind: 'none' }

type Standing = [string, ChipKind, string]

const OWN: Record<string, Standing> = {
  'Fast and clean': ['Fast and clean', 'v', 'You hit the time budget and the quality bar.'],
  'Careful but slow': ['Careful, a little slow', 'r', 'Your quality holds up, and your stages take longer than others doing the same ones. Your lead can show you where the time goes.'],
  'Quick, but marks come off': ['Quick, quality to watch', 'r', 'You keep to the time budget, and your quality is under the team’s. Slowing down on the checks usually closes the gap.'],
  'Behind on both': ['Room to grow', 'r', 'Your quality and your time are both behind the team’s. Your lead can go through the detail with you.'],
}

export const ownStanding = (sd: Standing): Standing => OWN[sd[0]] ?? sd

export function recordGaps(person: Person): { have: number; of: number; missing: string[]; invalid: string[] } {
  const steps = recordSteps(person)
  const typed = (k: string) => (k === 'bank' ? !!person.bank?.acct : k === 'pan' || k === 'uan' || k === 'aadhaar' ? !!person[k].trim() : false)
  const open = steps.filter((x) => !x.done)
  return {
    have: steps.length - open.length,
    of: steps.length,
    missing: open.filter((x) => !typed(x.k)).map((x) => x.label),
    invalid: open.filter((x) => typed(x.k)).map((x) => x.label),
  }
}

export const offFloor = (person: Pick<Person, 'dep' | 'cap'>): boolean => !person.dep.length && !person.cap

export function capacityNote(work: Pick<DayLoad, 'carried' | 'given' | 'room'>, avail: Person['avail'], isMe: boolean): string {
  if (avail !== 'ok') return `${labelOf(AVAIL, avail)[0]} today, so the engine passes ${isMe ? 'you' : 'them'} over. The ${work.carried} carried in from earlier days wait for ${isMe ? 'you' : 'them'}.`
  const head = `${work.carried} carried in from earlier days and ${work.given} given today.`
  return work.room
    ? `${head} ${work.room} more before the engine stops offering ${isMe ? 'you' : 'them'} work.`
    : `${head} At target, so the engine will not give ${isMe ? 'you' : 'them'} anything else today.`
}

export const deskNote = (work: Pick<DayLoad, 'carried'>): string =>
  work.carried ? `still to finish · ${work.carried} carried in` : 'still to finish'
