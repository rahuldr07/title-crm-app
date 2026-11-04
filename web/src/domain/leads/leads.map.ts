import type { ChipKind } from '@/data/types'
import { sumMoney } from '@/domain/invoices/invoices.map'
import type { ContactBody, LeadStatus, WireContact, WireImportReport, WireLead } from './leads.api'

export const STATUS_LABEL: Record<LeadStatus, [string, ChipKind]> = {
  new: ['New', 'n'],
  contacted: ['Contacted', 'b'],
  interested: ['Interested', 'r'],
  not_now: ['Not now', 'n'],
  won: ['Won', 'v'],
  lost: ['Lost', 'd'],
}

export const OPEN_STATUSES = ['new', 'contacted', 'interested', 'not_now'] as const

export const isClosed = (s: LeadStatus): boolean => s === 'won' || s === 'lost'

export const contactName = (c: Pick<WireContact, 'full_name' | 'email'>): string => c.full_name ?? c.email ?? 'Unnamed contact'

export function contactBody(v: { name: string; role: string; email: string; phone: string; main: boolean }): ContactBody {
  return {
    full_name: v.name.trim() || null,
    role: v.role.trim() || null,
    email: v.email.trim().toLowerCase() || null,
    phone: v.phone.trim() || null,
    is_main: v.main,
  }
}

export function contactProblem(v: { name: string; email: string }): string | null {
  if (!v.name.trim() && !v.email.trim()) return 'A name or an email, one of the two.'
  if (v.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim())) return 'That email does not look right.'
  return null
}

const CODE = /^[A-Z0-9]{2,8}$/

export function codeFor(company: string): string {
  const words = company.toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean)
  const initials = words.map((w) => w[0]).join('')
  const base = initials.length >= 2 ? initials : (words[0] ?? '').slice(0, 4)
  return base.slice(0, 8)
}

export const codeProblem = (code: string): string | null => (CODE.test(code.trim()) ? null : 'A client code is 2 to 8 capital letters or digits.')

const MONEY = /^\d{1,12}(\.\d{1,2})?$/

export const valueProblem = (v: string): string | null => (!v.trim() || MONEY.test(v.trim()) ? null : 'Write the value as dollars and cents, like 12000 or 12000.50.')

export interface NewLeadInput {
  company: string
  location: string
  status: 'new' | 'contacted' | 'interested' | 'not_now'
  owner: string
  value: string
  followUp: string
  note: string
  contactName: string
  contactEmail: string
  contactPhone: string
  contactRole: string
}

export function newLeadProblem(v: NewLeadInput): string | null {
  if (!v.company.trim()) return 'A company name is required.'
  if (!v.note.trim()) return 'Write what you know so far, so the lead starts with a note.'
  return contactProblem({ name: v.contactName, email: v.contactEmail }) ?? valueProblem(v.value)
}

export function newLeadBody(v: NewLeadInput) {
  return {
    company_name: v.company.trim(),
    ...(v.location.trim() ? { location_note: v.location.trim() } : {}),
    status: v.status,
    ...(v.owner ? { owner_id: v.owner } : {}),
    ...(v.value.trim() ? { expected_value: v.value.trim().includes('.') ? v.value.trim() : `${v.value.trim()}.00` } : {}),
    ...(v.followUp.trim() ? { next_follow_up_on: v.followUp.trim() } : {}),
    first_note: v.note.trim(),
    contacts: [contactBody({ name: v.contactName, role: v.contactRole, email: v.contactEmail, phone: v.contactPhone, main: true })],
  }
}

export interface Counts {
  all: number
  follow: number
  flagged: number
  quiet: number
  open: number
}

export function countsOf(list: readonly WireLead[]): Counts {
  const open = list.filter((l) => !isClosed(l.status))
  return {
    all: list.length,
    follow: list.filter((l) => l.needs_follow_up).length,
    flagged: open.filter((l) => l.flagged).length,
    quiet: open.filter((l) => l.staleness !== 'ok' && !l.flagged).length,
    open: open.length,
  }
}

export const idleText = (days: number): string => (days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`)

export const IMPORT_COLUMNS = 'company_name and note (required), location_note, status, owner_email, expected_value, next_follow_up_on, contact_name, contact_email, contact_phone, contact_role'

export function reportText(r: Pick<WireImportReport, 'dry_run' | 'rows' | 'valid' | 'created' | 'problems'>): string {
  if (!r.dry_run) return `${r.created} lead${r.created === 1 ? '' : 's'} added.`
  return r.problems.length ? `${r.valid} of ${r.rows} rows are ready. ${r.problems.length} need fixing before anything is added.` : `${r.valid} rows are ready to add.`
}

export const mayCommitImport = (r: Pick<WireImportReport, 'dry_run' | 'rows' | 'problems'> | null): boolean => !!r && r.dry_run && r.rows > 0 && r.problems.length === 0

export const problemLine = (p: WireImportReport['problems'][number]): string => `Row ${p.row}${p.company_name ? ` (${p.company_name})` : ''}: ${p.errors.join('; ')}`

export interface Named {
  id: string
  n: string
  srv?: { accountId: string | null } | undefined
}

export function ownerName(ownerId: string | null, staff: readonly Named[], me: { id: string; name: string } | null): string {
  if (!ownerId) return 'nobody yet'
  if (me && ownerId === me.id) return me.name
  return staff.find((s) => s.srv?.accountId === ownerId)?.n ?? 'a teammate'
}

export function ownerOptions(staff: readonly Named[]): (readonly [string, string])[] {
  return [['', 'Nobody yet'] as const, ...staff.flatMap((s) => (s.srv?.accountId ? [[s.srv.accountId, s.n] as const] : []))]
}

export function visible(list: readonly WireLead[], pill: string): readonly WireLead[] {
  if (pill === 'all') return list
  if (pill === 'follow') return list.filter((l) => l.needs_follow_up)
  if (pill === 'open') return list.filter((l) => !isClosed(l.status))
  return list.filter((l) => l.status === pill)
}

type OpenStatus = (typeof OPEN_STATUSES)[number]

const isOpen = (s: LeadStatus): s is OpenStatus => !isClosed(s)

export type BoardStep = { refused: string } | { open: 'win' | 'lose' } | { change: OpenStatus; from: OpenStatus }

export function boardStep(from: LeadStatus, to: LeadStatus, refusals: { change: string | null; win: string | null }): BoardStep {
  if (!isOpen(from)) return { refused: `A ${STATUS_LABEL[from][0].toLowerCase()} lead stays closed, so it cannot move back on the board.` }
  const refused = to === 'won' ? refusals.win : refusals.change
  if (refused) return { refused }
  if (to === 'won') return { open: 'win' }
  if (!isOpen(to)) return { open: 'lose' }
  return { change: to, from }
}

export function stageTotals(rows: readonly { stage: string; value: string | null }[]): Record<string, string> {
  const by = new Map<string, string[]>()
  for (const r of rows) if (r.value) by.set(r.stage, [...(by.get(r.stage) ?? []), r.value])
  return Object.fromEntries([...by].map(([k, v]) => [k, sumMoney(v)] as const).filter(([, v]) => v !== '0.00'))
}
