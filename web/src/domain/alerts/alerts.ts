import { stageName } from '@/domain/company/naming'
import { currentDepts } from '@/domain/company/departments'
import { currentStaff } from '@/domain/people/roster'
import { currentCheck as CHECK_OF } from '@/domain/counties/counties'
import { brokenLinks, lastCheckAge, nextLinkCheck } from '@/domain/counties/links'
import { pastDue } from '@/domain/orders/orderCounts'
import { ordersFor } from '@/domain/orders/orders'
import { isMineNow } from '@/domain/orders/mine'
import { dueMeta } from '@/domain/orders/orderState'
import { can, mayVisit, roleOf } from '@/domain/auth/permissions'
import { companyStore } from '@/domain/company/companyStore'
import type { Person } from '@/data/types'
import { followUpCount } from '@/domain/leads/leads'
import { now } from '@/shared/lib/clock'
import { availOn } from '@/domain/leave/leave'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { currentReportsBook } from '@/domain/reports/reportsBook'
import { alertFrom } from '@/domain/reports/reports.map'

const thinDepts = () =>
  currentDepts().filter(
    (d) => currentStaff().filter((x) => x.dep.includes(d.n) && x.active !== false && availOn(x, now()) === 'ok').length === 0,
  )

export interface Alert {
  k: 'broken-links' | 'link-check-due' | 'past-due' | 'follow-up' | 'thin-depts' | 'role-ending' | 'role-ended'
  sev: 'bad' | 'warn'
  t: string
  d: string
  go: string
  at?: Date
}

type Reader = Pick<Person, 'id' | 'r'>

const DAY = 86_400_000

const hears = (p: Reader, notify: string): boolean =>
  notify === 'everyone' ? true : notify === 'leads' ? can(p, 'all') || can(p, 'people') : can(p, 'people')

function roleNotices(p: Reader): Alert[] {
  const today = iso(now())
  return Object.entries(companyStore.get().second ?? {}).flatMap(([who, s]): Alert[] => {
    if (!s.until || (who !== p.id && s.by !== p.id)) return []
    const role = roleOf(s.r).n
    const on = fmtDate(parseIso(s.until))
    const left = (parseIso(s.until).getTime() - parseIso(today).getTime()) / DAY
    const yours = who === p.id
    const whose = yours ? 'Your' : `${currentStaff().find((x) => x.id === who)?.n ?? 'Someone'}’s`
    if (left >= 0 && left <= 3 && yours)
      return [{ k: 'role-ending', sev: 'warn', t: `Your ${role} role ends on ${on}`, d: 'Ask whoever gave it to you if you still need it.', go: 'mywork' }]
    if (left < 0 && left >= -7)
      return [{ k: 'role-ended', sev: 'warn', t: `${whose} ${role} role ended on ${on}`, d: yours ? 'What it let you do has stopped.' : 'Give it again from Settings › Roles and access if the cover is still needed.', go: yours ? 'mywork' : 'company', at: parseIso(s.until) }]
    return []
  })
}

export function alerts(reader?: Reader): Alert[] {
  const all = companyAlerts(reader)
  return reader ? [...all.filter((a) => mayVisit(reader as Person, a.go)), ...roleNotices(reader)] : all
}

function companyAlerts(reader?: Reader): Alert[] {
  const book = currentReportsBook()
  if (book.server) return book.alerts.map(alertFrom)
  const out: Alert[] = []
  const linked = !reader || hears(reader, CHECK_OF().notify)
  const bl = brokenLinks()
  if (linked && bl.length) {
    const names = [...new Set(bl.map((x) => x.c.n))]
    out.push({
      k: 'broken-links',
      sev: 'bad',
      t: `${bl.length} county link${bl.length === 1 ? '' : 's'} not working`,
      d: `${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and others' : ''}, found by the check ${lastCheckAge() ?? 'not yet run'}`,
      go: 'linkcheck',
      ...(CHECK_OF().last ? { at: CHECK_OF().last as Date } : {}),
    })
  }
  if (linked && now() >= nextLinkCheck()) {
    out.push({
      k: 'link-check-due',
      sev: 'warn',
      t: 'Link check is due',
      d: `Every ${CHECK_OF().every} days · last ran ${CHECK_OF().last ? fmtDate(CHECK_OF().last as Date) : 'never'}`,
      go: 'linkcheck',
      at: nextLinkCheck(),
    })
  }
  const lead = !reader || can(reader, 'all')
  const late = !reader ? pastDue() : lead ? ordersFor(reader, pastDue()) : pastDue().filter((o) => isMineNow(o, reader.id))
  const one = !lead && late.length === 1 ? late[0] : undefined
  if (one) {
    out.push({ k: 'past-due', sev: 'bad', t: `${one.id} is ${dueMeta(one.due).late ?? ''} late`, d: 'It is yours now. Finish it or tell your lead what is holding it.', go: `orders/${one.id}` })
  } else if (late.length) {
    out.push({
      k: 'past-due',
      sev: 'bad',
      t: lead ? `${late.length} order${late.length === 1 ? '' : 's'} past due` : `${late.length} of your orders are past due`,
      d: lead ? 'The client is already owed an explanation' : late.map((o) => o.id).slice(0, 3).join(', '),
      go: 'orders',
    })
  }
  const fu = followUpCount()
  if (fu) {
    out.push({
      k: 'follow-up',
      sev: 'warn',
      t: `${fu} lead${fu === 1 ? '' : 's'} need following up`,
      d: 'Flagged, or gone quiet on their own',
      go: 'leads',
    })
  }
  const thin = thinDepts()
  if (thin.length) {
    out.push({
      k: 'thin-depts',
      sev: 'bad',
      t: `${thin.map((d) => stageName(d.n)).join(', ')} has nobody available`,
      d: 'Any order needing that stage has nowhere to go',
      go: 'company',
    })
  }
  return out
}
