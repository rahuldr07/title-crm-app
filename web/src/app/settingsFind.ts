import type { IconName } from './navIcons'
import type { Section } from './settings'

export const SECTION_ICON: Record<string, IconName> = {
  company: 'home',
  holidays: 'calendar',
  setup: 'check',
  integrations: 'plug',
  departments: 'users',
  roles: 'lock',
  attendance: 'clock',
  leave: 'sun',
  requests: 'check',
  workflow: 'list',
  turnaround: 'flag',
  assignment: 'shuffle',
  qc: 'star',
  products: 'dollar',
  counties: 'map',
  pay: 'rupee',
  loans: 'coins',
  petty: 'wallet',
  appearance: 'moon',
  notifications: 'bell',
  security: 'file',
}

export const SECTION_WORDS: Record<string, string> = {
  company: 'name timezone date format plan seats export workspace',
  holidays: 'calendar closed office us india festival',
  setup: 'onboarding checklist start',
  integrations: 'connections services email api',
  departments: 'teams qc',
  roles: 'permissions permission access users menu who can see rights',
  attendance: 'late mark shift overtime check-in office site location',
  requests: 'leave overtime shift swap advance loan claim correction allow enable disable on off ask',
  leave: 'days vacation sick casual annual allowed policy kinds',
  workflow: 'stages steps process',
  turnaround: 'sla turnaround due deadline promise promised clock tat hours time',
  assignment: 'assign queue routing levels',
  qc: 'quality rating score qc',
  products: 'prices pricing catalog rates fees',
  counties: 'county links register import',
  pay: 'salary payroll deductions',
  loans: 'loan advance limits',
  petty: 'cash box',
  appearance: 'theme dark mode text size font density',
  notifications: 'email bell alerts',
  security: 'audit log privacy support access',
}

export function findSections(shown: readonly Pick<Section, 'id' | 'label' | 'mainLabel' | 'group'>[], query: string): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const has = (text: string) => words.every((w) => text.includes(w))
  const named = shown.filter((s) => has(s.label.toLowerCase()))
  const found = shown.filter((s) => !named.includes(s) && has(`${s.label} ${s.mainLabel ?? ''} ${s.group} ${SECTION_WORDS[s.id] ?? ''}`.toLowerCase()))
  return [...named, ...found].map((s) => s.id)
}
