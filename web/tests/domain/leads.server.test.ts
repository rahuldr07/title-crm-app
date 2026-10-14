import { describe, expect, it } from 'vitest'
import {
  codeFor,
  codeProblem,
  contactBody,
  contactName,
  contactProblem,
  countsOf,
  idleText,
  mayCommitImport,
  newLeadBody,
  newLeadProblem,
  ownerName,
  ownerOptions,
  problemLine,
  reportText,
  valueProblem,
  visible,
  type NewLeadInput,
} from '@/domain/leads/leads.map'
import { currentLeadBook, leadRefusal, leaveServerLeads, setServerLeads } from '@/domain/leads/leadBook'
import { followUpCount } from '@/domain/leads/leads'
import type { WireLead } from '@/domain/leads/leads.api'

const lead = (over: Partial<WireLead> = {}): WireLead => ({
  id: 'l1',
  company_name: 'Vanderbilt American Title',
  location_note: null,
  status: 'new',
  owner_id: null,
  expected_value: null,
  next_follow_up_on: null,
  flagged: false,
  lost_reason: null,
  won_at: null,
  client_id: null,
  last_activity_at: '2026-08-01T00:00:00Z',
  days_idle: 2,
  staleness: 'ok',
  needs_follow_up: false,
  main_contact: null,
  ...over,
})

const input = (over: Partial<NewLeadInput> = {}): NewLeadInput => ({ company: 'Acme Title', location: '', status: 'new', owner: '', value: '', followUp: '', note: 'Met at a conference', contactName: 'Dana', contactEmail: '', contactPhone: '', contactRole: '', ...over })

describe('counts and filters', () => {
  const list = [lead(), lead({ id: 'l2', flagged: true, needs_follow_up: true }), lead({ id: 'l3', staleness: 'warn', needs_follow_up: true }), lead({ id: 'l4', status: 'won' }), lead({ id: 'l5', status: 'lost', needs_follow_up: false })]
  it('counts from the server flags rather than recomputing', () => {
    expect(countsOf(list)).toEqual({ all: 5, follow: 2, flagged: 1, quiet: 1, open: 3 })
  })
  it('filters by pill', () => {
    expect(visible(list, 'follow').map((l) => l.id)).toEqual(['l2', 'l3'])
    expect(visible(list, 'open')).toHaveLength(3)
    expect(visible(list, 'won').map((l) => l.id)).toEqual(['l4'])
    expect(visible(list, 'all')).toHaveLength(5)
  })
  it('says how long ago', () => {
    expect(idleText(0)).toBe('today')
    expect(idleText(1)).toBe('1 day ago')
    expect(idleText(9)).toBe('9 days ago')
  })
})

describe('contacts', () => {
  it('needs a name or an email, and a real email', () => {
    expect(contactProblem({ name: '', email: '' })).toMatch(/name or an email/)
    expect(contactProblem({ name: '', email: 'x@y' })).toMatch(/email/)
    expect(contactProblem({ name: 'Dana', email: '' })).toBeNull()
  })
  it('sends blanks as null and lowercases the email', () => {
    expect(contactBody({ name: ' Dana ', role: '', email: 'D@X.COM', phone: '', main: true })).toEqual({ full_name: 'Dana', role: null, email: 'd@x.com', phone: null, is_main: true })
    expect(contactName({ full_name: null, email: 'a@b.co' })).toBe('a@b.co')
  })
})

describe('new lead', () => {
  it('asks for a company, a first note and a way to reach someone', () => {
    expect(newLeadProblem(input({ company: ' ' }))).toMatch(/company/)
    expect(newLeadProblem(input({ note: '' }))).toMatch(/note/)
    expect(newLeadProblem(input({ contactName: '' }))).toMatch(/name or an email/)
    expect(newLeadProblem(input({ value: '12k' }))).toMatch(/dollars and cents/)
    expect(newLeadProblem(input())).toBeNull()
  })
  it('builds the body with the contact as main and the value as dollars and cents', () => {
    const body = newLeadBody(input({ value: '12000', owner: 'u1', followUp: '2026-08-20', location: 'Houston' }))
    expect(body).toMatchObject({ company_name: 'Acme Title', location_note: 'Houston', owner_id: 'u1', expected_value: '12000.00', next_follow_up_on: '2026-08-20', first_note: 'Met at a conference' })
    expect(body.contacts).toEqual([{ full_name: 'Dana', role: null, email: null, phone: null, is_main: true }])
    expect(newLeadBody(input()).expected_value).toBeUndefined()
  })
  it('accepts a decimal value and an empty one', () => {
    expect(valueProblem('')).toBeNull()
    expect(valueProblem('12000.5')).toBeNull()
    expect(valueProblem('12000.555')).not.toBeNull()
  })
})

describe('winning', () => {
  it('suggests a client code from the company name', () => {
    expect(codeFor('Vanderbilt American Title')).toBe('VAT')
    expect(codeFor('Meridian')).toBe('MERI')
    expect(codeFor('A')).toBe('A')
    expect(codeProblem('VAT')).toBeNull()
    expect(codeProblem('v')).not.toBeNull()
    expect(codeProblem('TOOLONGCODE')).not.toBeNull()
  })
})

describe('owners', () => {
  const staff = [{ id: 's1', n: 'Meera', srv: { accountId: 'a1' } }, { id: 's2', n: 'Raj', srv: { accountId: null } }]
  it('names the owner from the account id', () => {
    expect(ownerName(null, staff, null)).toBe('nobody yet')
    expect(ownerName('a1', staff, null)).toBe('Meera')
    expect(ownerName('me', staff, { id: 'me', name: 'Owner' })).toBe('Owner')
    expect(ownerName('zz', staff, null)).toBe('a teammate')
  })
  it('offers only people who can sign in', () => {
    expect(ownerOptions(staff)).toEqual([['', 'Nobody yet'], ['a1', 'Meera']])
  })
})

describe('import', () => {
  const report = (over = {}) => ({ dry_run: true, rows: 3, valid: 2, created: 0, problems: [{ row: 3, company_name: 'Acme', errors: ['status: bad'] }], ...over })
  it('reports a dry run, then the commit', () => {
    expect(reportText(report())).toMatch(/2 of 3 rows are ready. 1 need fixing/)
    expect(reportText(report({ problems: [], valid: 3 }))).toBe('3 rows are ready to add.')
    expect(reportText(report({ dry_run: false, created: 1 }))).toBe('1 lead added.')
    expect(problemLine(report().problems[0] as never)).toBe('Row 3 (Acme): status: bad')
  })
  it('commits only after a clean dry run', () => {
    expect(mayCommitImport(null)).toBe(false)
    expect(mayCommitImport(report())).toBe(false)
    expect(mayCommitImport(report({ problems: [] }))).toBe(true)
    expect(mayCommitImport(report({ problems: [], dry_run: false }))).toBe(false)
    expect(mayCommitImport(report({ problems: [], rows: 0 }))).toBe(false)
  })
})

describe('refusals and the badge', () => {
  const book = { server: true, caps: { view: true, manage: true, clients: true, priced: true }, unread: [] as never[] }
  it('needs leads.manage, clients.manage to win, and a readable list', () => {
    expect(leadRefusal({ ...book, caps: { ...book.caps, manage: false } }, 'Adding')).toMatch(/leads\.manage/)
    expect(leadRefusal({ ...book, caps: { ...book.caps, clients: false } }, 'Winning', 'clients')).toMatch(/clients\.manage/)
    expect(leadRefusal({ ...book, unread: ['leads'] }, 'Adding')).toMatch(/could not be read/)
    expect(leadRefusal(book, 'Adding')).toBeNull()
  })
  it('counts the seed leads when no server answers', () => {
    expect(currentLeadBook().server).toBe(false)
    expect(followUpCount([])).toBe(0)
  })
  it('takes the badge from the server count while it answers and drops it after', () => {
    setServerLeads({ leads: [], followUps: 7, settings: null, caps: { view: true, manage: true, clients: true, priced: true }, unread: [] })
    expect(followUpCount([])).toBe(7)
    setServerLeads({ leads: [], followUps: null, settings: null, caps: { view: true, manage: true, clients: true, priced: true }, unread: ['followUps'] })
    expect(followUpCount([])).toBe(0)
    leaveServerLeads()
    expect(currentLeadBook().server).toBe(false)
  })
})
