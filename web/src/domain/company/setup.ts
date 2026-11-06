import type { SlaRule } from '@/data/budget'
import type { Product } from '@/data/types'
import { companyStore } from './companyStore'
import { stageName } from './naming'
import { currentCounties } from '@/domain/counties/counties'
import { brokenLinks, nextLinkCheck } from '@/domain/counties/links'
import { availOn } from '@/domain/leave/leave'
import { currentLeaveTypes } from '@/domain/leave/leaveStore'
import { now } from '@/shared/lib/clock'
import { defaultRule } from '@/domain/assignment/sla'

export const underPromised = (sla: SlaRule[], products: readonly Product[]): Product[] => {
  const fb = defaultRule(sla).h
  return products.filter((p) => !sla.some((x) => x.pr === p.id) && p.h > fb)
}

export interface SetupStep {
  key: string
  title: string
  detail: string
  done: boolean
  route: string
  tab?: string
  sub?: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function setupSteps(products: readonly Product[]): SetupStep[] {
  const c = companyStore.get()
  const active = c.staff.filter((s) => s.active !== false)
  const pipeline = c.depts.filter((d) => d.auto !== false)
  const empty = pipeline.filter((d) => !active.some((s) => s.dep.includes(d.n) && availOn(s, now()) === 'ok'))
  const under = underPromised(c.sla, products)
  const sums = [c.budget.base, ...c.budget.over.map((o) => o.shares)].map((x) => Object.values(x).reduce((a, b) => a + b, 0))
  const roleless = c.roles.filter((r) => !active.some((s) => s.r === r.id))
  const broken = brokenLinks().length
  const counties = currentCounties()
  return [
    { key: 'profile', title: 'Company profile', detail: c.profile.name && c.profile.state ? `${c.profile.name}, ${c.profile.state}, ${c.profile.tz}, dates as ${c.profile.dateFormat}` : 'Name the company and its home state', done: !!(c.profile.name && c.profile.state), route: 'company', tab: 'Company' },
    { key: 'depts', title: 'Departments and who staffs them', detail: empty.length ? `${empty.map((d) => stageName(d.n)).join(', ')} ${empty.length === 1 ? 'has' : 'have'} nobody available, so work there becomes an exception` : `${plural(pipeline.length, 'pipeline stage')}, each with someone available today`, done: !empty.length, route: 'company', tab: 'Departments' },
    { key: 'workflow', title: 'Workflow stages and names', detail: `${plural(c.statuses.length, 'status', 'statuses')}; stage names read the same on every screen`, done: true, route: 'company', tab: 'Workflow' },
    { key: 'sla', title: 'Client promise (turnaround)', detail: under.length ? `${under.map((p) => p.id).join(', ')} take longer than the fallback promise; add a rule for each` : `${plural(c.sla.length - 1, 'rule')} plus the fallback`, done: !under.length, route: 'company', tab: 'Turnaround & SLA' },
    { key: 'budgets', title: 'Stage budgets', detail: sums.every((x) => x === 100) ? 'Every split adds up to 100%' : 'A split does not add up to 100%', done: sums.every((x) => x === 100), route: 'company', tab: 'Turnaround & SLA', sub: 'Stage budgets' },
    { key: 'roles', title: 'Roles and who holds them', detail: roleless.length ? `Nobody holds ${roleless.map((r) => r.n).join(', ')} yet` : `${plural(c.roles.length, 'role')}, each held by someone`, done: true, route: 'company', tab: 'Roles' },
    { key: 'payroll', title: 'Payroll rules', detail: `Basic ${c.pay.basicPct}% of CTC, PF ${c.pay.pfPct}%, professional tax for ${c.pay.ptState}`, done: true, route: 'company', tab: 'Payroll' },
    { key: 'leave', title: 'Leave policy', detail: `${plural(currentLeaveTypes().length, 'kind')} of leave`, done: currentLeaveTypes().length > 0, route: 'leave', tab: 'Policy' },
    { key: 'attendance', title: 'Shifts and attendance rules', detail: 'Sites, shifts, grace and late marks', done: true, route: 'attend', tab: 'Rules' },
    { key: 'counties', title: 'Counties and their links', detail: broken ? `${plural(broken, 'link')} not working` : `${plural(counties.length, 'county', 'counties')} covered`, done: counties.length > 0 && !broken, route: 'counties' },
    { key: 'linkcheck', title: 'Link check', detail: now() >= nextLinkCheck() ? 'The check is due: run it' : 'Runs on schedule', done: now() < nextLinkCheck(), route: 'linkcheck' },
    { key: 'integrations', title: 'Integrations', detail: 'Mailbox intake, accounting and chat; each needs the server', done: true, route: 'integ' },
  ]
}
