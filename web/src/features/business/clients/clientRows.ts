import { LSTATUS } from '@/data/budget'
import { STALE_BAD, STALE_WARN } from '@/data/business'
import type { ChipKind, Client, Lead } from '@/data/types'
import { STATUS_LABEL } from '@/domain/leads/leads.map'
import type { WireLead } from '@/domain/leads/leads.api'
import { lastTouch } from '@/domain/leads/leads'
import { whoName } from '@/domain/people/roster'
import { fmtDate, labelOf, money } from '@/shared/lib/format'

export type ClientView = 'all' | 'clients' | 'prospects' | 'follow' | 'inactive' | 'lost'

export interface ClientFacts {
  open: number | null
  owed: number | null
  late: { amount: number; days: number } | null
  lastOrder: Date | null
}

export interface ClientRow {
  key: string
  kind: 'client' | 'prospect'
  name: string
  sub: string
  stage: string
  tone: 'ok' | 'warn' | 'bad' | undefined
  owner: string | null
  value: number | null
  last: Date | null
  follow: boolean
  facts: ClientFacts | null
  search: string
  to: { to: string; params: Record<string, string> }
}

export const CLIENT_VIEWS: readonly (readonly [ClientView, string, string])[] = [
  ['all', 'All records', ''],
  ['clients', 'Clients', 'that are clients'],
  ['prospects', 'Prospects', 'that are prospects'],
  ['follow', 'Needs follow-up', 'that need following up'],
  ['inactive', 'Inactive', 'that are inactive'],
  ['lost', 'Lost', 'that were lost'],
]

export const VIEW_NOTES: Record<ClientView, string> = { all: 'Clients and prospects', clients: 'Existing customers', prospects: 'Potential customers', follow: 'Contact is due', inactive: 'No longer ordering', lost: 'Closed prospects' }

export function viewOf(asked: string | undefined, part: string | undefined): { view: ClientView; board: boolean } {
  if (asked === 'board') return { view: 'prospects', board: true }
  const view = CLIENT_VIEWS.find(([k]) => k === asked)?.[0]
  return { view: view ?? (part === 'prospects' ? 'prospects' : 'all'), board: false }
}

const DAY = 86400000

const clientRow = (c: Client, facts: ClientFacts | null): ClientRow => ({
  key: `c:${c.n}`,
  kind: 'client',
  name: c.n,
  sub: c.dn && c.dn !== c.n ? `Code ${c.dn}` : '',
  stage: c.active === false ? 'Inactive' : 'Client',
  tone: undefined,
  owner: null,
  value: c.deal ?? null,
  last: null,
  follow: false,
  facts,
  search: `${c.n} ${c.dn} ${c.e}`,
  to: { to: '/clients/$clientCode', params: { clientCode: c.n } },
})

const prospect = (id: string, name: string, place: string | null, stage: string): Pick<ClientRow, 'key' | 'kind' | 'name' | 'sub' | 'stage' | 'to'> => ({
  key: `l:${id}`,
  kind: 'prospect',
  name,
  sub: stage === 'Lost' ? 'Was a prospect' : place ? `Prospect · ${place}` : 'Prospect',
  stage,
  to: { to: '/clients/prospects/$leadId', params: { leadId: id } },
})

export function clientRows(clients: readonly Client[], leads: readonly Lead[], today: Date, factsOf: (c: Client) => ClientFacts | null = () => null): ClientRow[] {
  const prospects = leads
    .filter((l) => !(l.st === 'won' && l.client))
    .map((l): ClientRow => {
      const last = lastTouch(l)
      const age = Math.max(0, Math.floor((today.getTime() - last.getTime()) / DAY))
      const quiet = !['won', 'lost', 'notnow'].includes(l.st)
      return {
        ...prospect(l.id, l.co, l.loc === '—' ? null : l.loc, labelOf(LSTATUS, l.st)[0]),
        tone: !quiet ? 'ok' : age >= STALE_BAD ? 'bad' : age >= STALE_WARN ? 'warn' : 'ok',
        owner: whoName(l.own),
        value: l.deal ?? null,
        last,
        follow: !['won', 'lost'].includes(l.st) && (!!l.flag || (quiet && age >= STALE_WARN)),
        facts: null,
        search: `${l.co} ${l.loc} ${l.contacts.map((c) => `${c.n} ${c.e}`).join(' ')}`,
      }
    })
  return [...clients.map((c) => clientRow(c, factsOf(c))), ...prospects.sort((a, b) => Number(b.follow) - Number(a.follow) || +(a.last ?? 0) - +(b.last ?? 0))]
}

export function serverClientRows(clients: readonly Client[], leads: readonly WireLead[], owner: (id: string | null) => string): ClientRow[] {
  const prospects = leads
    .filter((l) => !(l.status === 'won' && l.client_id))
    .map((l): ClientRow => ({
      ...prospect(l.id, l.company_name, l.location_note, STATUS_LABEL[l.status][0]),
      tone: l.staleness,
      owner: owner(l.owner_id),
      value: l.expected_value === null ? null : Number(l.expected_value),
      last: new Date(l.last_activity_at),
      follow: l.needs_follow_up,
      facts: null,
      search: `${l.company_name} ${l.location_note ?? ''} ${l.main_contact ? `${l.main_contact.full_name ?? ''} ${l.main_contact.email ?? ''}` : ''}`,
    }))
  return [...clients.map((c) => clientRow(c, null)), ...prospects.sort((a, b) => Number(b.follow) - Number(a.follow))]
}

export function inView(row: ClientRow, view: ClientView): boolean {
  if (row.stage === 'Lost') return view === 'lost'
  if (view === 'lost') return false
  if (view === 'prospects') return row.kind === 'prospect'
  if (view === 'follow') return row.follow
  if (view === 'inactive') return row.stage === 'Inactive'
  if (row.stage === 'Inactive') return false
  return view === 'all' || row.kind === 'client'
}

const CHIP: Record<string, ChipKind> = { Client: 'v', Won: 'v', Inactive: 'n', Lost: 'd', 'Not now': 'n' }

export const stageChip = (row: ClientRow): ChipKind => CHIP[row.stage] ?? 'b'

const DAYS = (last: Date, today: Date) => Math.max(0, Math.floor((today.getTime() - last.getTime()) / DAY))

export const lastText = (last: Date, today: Date): string => {
  const days = DAYS(last, today)
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

export const clientNow = (f: ClientFacts | null, priced: boolean): string => {
  if (!f) return ''
  const owed = priced && f.late ? `${money(f.late.amount)} late` : priced && f.owed ? `${money(f.owed)} owed` : null
  return [f.open === null ? null : `${f.open} open order${f.open === 1 ? '' : 's'}`, owed].filter(Boolean).join(' · ')
}

export const matches = (row: ClientRow, query: string): boolean => {
  const q = query.trim().toLowerCase()
  return !q || `${row.name} ${row.sub} ${row.stage} ${row.owner ?? ''} ${row.search}`.toLowerCase().includes(q)
}

export function clientsCsv(rows: readonly ClientRow[], priced: boolean): (string | number)[][] {
  return [
    ['Name', 'Client or prospect', 'Stage', 'Looked after by', ...(priced ? ['Worth a year (USD)'] : []), 'Last contact'],
    ...rows.map((r) => [r.name, r.kind, r.stage, r.owner ?? '', ...(priced ? [r.value ?? ''] : []), r.last ? fmtDate(r.last) : '']),
  ]
}
