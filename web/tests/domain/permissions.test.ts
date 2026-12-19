import { describe, expect, it } from 'vitest'
import { can, decidesOwn, mayVisit, roleName, roleOf } from '@/domain/auth/permissions'
import { accountWho, barFor, homeOf, menuFor, whoOf } from '@/domain/auth/menu'
import { NAVPERM, ROLELIST } from '@/data/org'
import { STAFF } from '@/data/people'
import { personById, whoName, currentStaff, saveStaff } from '@/domain/people/roster'
import { saveRole } from '@/domain/auth/roles'
import { newPerson } from '@/domain/people/people'
import type { Person } from '@/data/types'

const person = (id: string): Person => {
  const p = STAFF.find((s) => s.id === id)
  if (!p) throw new Error(`No seeded person "${id}"`)
  return p
}

const ADMIN = person('hw')
const LEAD = person('sk')
const STAFF_SEARCH = person('us')
const STAFF_QC = person('jr')

const routesIn = (p: Person) => menuFor(whoOf(p)).flatMap((g) => g.t.map((t) => t.to))

describe('roles carry the capabilities they claim', () => {
  it('admin holds everything except overriding a blocking rule', () => {
    const admin = roleOf('admin')
    expect(admin.p).toEqual(
      expect.arrayContaining(['own', 'all', 'assign', 'pricing', 'qc', 'config', 'people', 'export']),
    )
    expect(admin.p).not.toContain('override')
  })

  it('a lead assigns work and sees every order, but not pricing or configuration', () => {
    expect(can(LEAD, 'assign')).toBe(true)
    expect(can(LEAD, 'all')).toBe(true)
    expect(can(LEAD, 'pricing')).toBe(false)
    expect(can(LEAD, 'config')).toBe(false)
    expect(can(LEAD, 'people')).toBe(false)
  })

  it('production staff see only their own work', () => {
    expect(can(STAFF_SEARCH, 'own')).toBe(true)
    expect(can(STAFF_SEARCH, 'all')).toBe(false)
    expect(can(STAFF_SEARCH, 'assign')).toBe(false)
    expect(can(STAFF_SEARCH, 'pricing')).toBe(false)
  })

  it('QC staff may enter ratings, and are still production staff otherwise', () => {
    expect(can(STAFF_QC, 'qc')).toBe(true)
    expect(can(STAFF_QC, 'all')).toBe(false)
    expect(can(STAFF_QC, 'assign')).toBe(false)
  })

  it('nobody holds a capability that is not declared in the role list', () => {
    const declared = new Set(ROLELIST.flatMap((r) => r.p))
    for (const need of Object.values(NAVPERM)) {
      if (need) expect(declared.has(need), `no role grants "${need}"`).toBe(true)
    }
  })
})

describe('the menu is shaped by the job', () => {
  const menu = (p: Person) => menuFor(whoOf(p)).map((g) => [g.l, g.t.map((t) => t.label)])

  it('gives staff their own work and nothing that would refuse them', () => {
    expect(menu(STAFF_SEARCH)).toEqual([['', ['My work', 'Orders', 'Counties', 'My time', 'My pay']]])
  })

  it('gives a QC the Team desk of the people they check as well', () => {
    expect(menu(STAFF_QC)).toEqual([['', ['My work', 'Orders', 'Team', 'Counties', 'My time', 'My pay']]])
  })

  it('gives a lead who works a stage Overview, Team, Approvals, Counties and Reports, Performance and Team time under People, and their own time and pay apart', () => {
    expect(menu(LEAD)).toEqual([
      ['', ['Overview', 'My work', 'Orders', 'Team', 'Approvals', 'Counties', 'Reports']],
      ['People', ['Performance', 'Team time']],
      ['Me', ['My time', 'My pay']],
    ])
  })

  it('gives a company admin the business, people and office groups and Settings', () => {
    expect(menu(ADMIN)).toEqual([
      ['', ['Overview', 'Orders', 'Team', 'Approvals']],
      ['Business', ['Clients', 'Billing']],
      ['People', ['People', 'Performance', 'Team time', 'Payroll', 'Hiring']],
      ['Office', ['Petty cash', 'Reports']],
      ['', ['Settings']],
      ['Me', ['My time', 'My pay']],
    ])
  })

  it('puts the personal set on the phone bar for anyone without every order, else the team set', () => {
    expect(barFor(whoOf(STAFF_SEARCH))).toEqual(['/mywork', '/orders', '/chat', '/me/time', '/me/pay'])
    expect(barFor(whoOf(STAFF_QC))).toEqual(['/mywork', '/orders', '/chat', '/me/time', '/me/pay'])
    expect(barFor(whoOf(LEAD))).toEqual(['/dash', '/orders', '/chat', '/approvals', '/team'])
    expect(barFor(whoOf(ADMIN))).toEqual(['/dash', '/orders', '/chat', '/approvals', '/team'])
  })

  it('lands each person on the first item of their menu', () => {
    expect([STAFF_SEARCH, STAFF_QC, LEAD, ADMIN].map((p) => homeOf(whoOf(p)))).toEqual(['/mywork', '/mywork', '/dash', '/dash'])
  })
})

describe('navigation reflects capability', () => {
  it('an admin sees more of the sidebar than a lead, who sees more than staff', () => {
    expect(routesIn(ADMIN).length).toBeGreaterThan(routesIn(LEAD).length)
    expect(routesIn(LEAD).length).toBeGreaterThan(routesIn(STAFF_SEARCH).length)
  })

  it('shows Team to whoever assigns work or checks a stage', () => {
    expect(routesIn(ADMIN)).toContain('/team')
    expect(routesIn(LEAD)).toContain('/team')
    expect(routesIn(STAFF_QC)).toContain('/team')
    expect(routesIn(STAFF_SEARCH)).not.toContain('/team')
  })

  it('payroll, invoicing and petty cash need pricing', () => {
    for (const route of ['/payroll', '/billing', '/petty']) {
      expect(routesIn(ADMIN)).toContain(route)
      expect(routesIn(LEAD)).not.toContain(route)
      expect(routesIn(STAFF_SEARCH)).not.toContain(route)
    }
  })

  it('people and hiring need people', () => {
    for (const route of ['/people', '/hiring']) {
      expect(routesIn(ADMIN)).toContain(route)
      expect(routesIn(STAFF_SEARCH)).not.toContain(route)
    }
  })

  it('the personal screens are the inverse of the company ones', () => {
    expect(routesIn(ADMIN)).toContain('/dash')
    expect(routesIn(ADMIN)).not.toContain('/mywork')
    expect(routesIn(STAFF_SEARCH)).toContain('/mywork')
    expect(routesIn(STAFF_SEARCH)).not.toContain('/dash')
  })

  it('a server account that only runs payroll has no Approvals to open', () => {
    const routes = (...caps: string[]) => menuFor(accountWho((k) => caps.includes(k))).flatMap((g) => g.t.map((t) => t.to))
    expect(routes('payroll.prepare', 'payroll.manage')).not.toContain('/approvals')
    expect(routes('leave.approve')).toContain('/approvals')
  })

  it('everyone signed in reaches the open screens', () => {
    for (const route of ['/orders', '/me/time', '/me/pay']) {
      for (const p of [ADMIN, LEAD, STAFF_SEARCH, STAFF_QC]) {
        expect(routesIn(p), `${route} for ${p.n}`).toContain(route)
      }
    }
  })
})

describe('showing a nav item and opening the URL agree', () => {
  it.each([
    ['admin', ADMIN],
    ['lead', LEAD],
    ['search staff', STAFF_SEARCH],
    ['QC staff', STAFF_QC],
  ])('%s: every shown route is allowed', (_label, p) => {
    for (const route of routesIn(p)) expect(mayVisit(p, route), `${route} for ${p.n}`).toBe(true)
  })

  it('an unknown route needs no capability, and an absent person has none', () => {
    expect(mayVisit(ADMIN, 'not-a-route')).toBe(true)
    expect(mayVisit(undefined, 'orders')).toBe(true)
    expect(mayVisit(undefined, 'payroll')).toBe(false)
    expect(can(undefined, 'all')).toBe(false)
  })
})

describe('deciding a request', () => {
  it('is refused to the person who asked', () => {
    expect(decidesOwn(['sk'], 'sk')).toBe(true)
  })

  it('is refused to either side of a swap', () => {
    expect(decidesOwn(['us', 'ln'], 'ln')).toBe(true)
    expect(decidesOwn(['us', 'ln'], 'us')).toBe(true)
  })

  it('is open to anyone else', () => {
    expect(decidesOwn(['us', 'ln'], 'sk')).toBe(false)
  })
})

describe('an edited role', () => {
  const lead = STAFF.find((s) => s.r === 'lead')!

  it('grants what was added', () => {
    expect(can(lead, 'pricing')).toBe(false)
    const role = ROLELIST.find((r) => r.id === 'lead')!
    saveRole({ id: 'hw', r: 'admin' }, { ...role, p: [...role.p, 'pricing'] }, 'lead')
    expect(can(lead, 'pricing')).toBe(true)
  })

  it('withdraws what was removed', () => {
    const role = ROLELIST.find((r) => r.id === 'lead')!
    saveRole({ id: 'hw', r: 'admin' }, { ...role, p: role.p.filter((k) => k !== 'assign') }, 'lead')
    expect(can(lead, 'assign')).toBe(false)
  })

  it('names the role as edited', () => {
    const role = ROLELIST.find((r) => r.id === 'lead')!
    saveRole({ id: 'hw', r: 'admin' }, { ...role, n: 'Team lead' }, 'lead')
    expect(roleName('lead')).toBe('Team lead')
  })
})

describe('people are found on the roster the company edits', () => {
  it('finds someone added after the seed', () => {
    saveStaff({ id: 'hw', r: 'admin' }, { ...newPerson(), n: 'Nia Brooks', e: 'nia.brooks@keystoneabstract.com' })
    const added = currentStaff().find((s) => s.n === 'Nia Brooks')
    expect(added).toBeDefined()
    expect(personById(added?.id ?? '')?.n).toBe('Nia Brooks')
  })

  it('names someone by the name they were last saved with', () => {
    saveStaff({ id: 'hw', r: 'admin' }, { ...STAFF_SEARCH, n: 'Uma Sen' }, STAFF_SEARCH.id)
    expect(whoName(STAFF_SEARCH.id)).toBe('Uma Sen')
  })
})
