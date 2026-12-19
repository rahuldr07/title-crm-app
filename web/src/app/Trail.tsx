import { useRouterState } from '@tanstack/react-router'
import { companyStore } from '@/domain/company/companyStore'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit } from '@/domain/auth/permissions'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { personById } from '@/domain/people/roster'
import { leadById } from '@/domain/leads/leads'
import { useLoanOwners } from '@/domain/loans/loanOwners'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { trailOf } from './crumbs'
import { hostAt, partsFor } from './parts'
import { sectionsFor } from './settings'
import { useVariant } from '@/shared/lib/appearance'

export function Trail() {
  const { me } = useSession()
  const ui = useVariant()
  const navigate = useGo()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const shown = menuFor(whoOf(me)).flatMap((g) => g.t.map((t) => t.to))
  const owners = useLoanOwners()
  const crumbs = trailOf(pathname, {
    may: (to) => {
      const host = hostAt(to)
      return mayVisit(me, to) && (!host || partsFor(host, whoOf(me)).length > 0)
    },
    name: (id) => personById(id)?.n,
    mine: (id) => id === me.id,
    lead: (id) => leadById(id)?.co,
    staffParent: shown.includes('/people'),
    teamParent: shown.includes('/team'),
    loan: (id) => owners[id],
    section: (id) => sectionsFor(whoOf(me), ui).find((x) => x.id === id)?.label,
    role: (id) => companyStore.get().roles.find((r) => r.id === id)?.n,
  })
  if (crumbs.length < 2) return null
  return (
    <nav className="tf-crumb print:hidden" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((c) => (
          <li key={c.label} aria-current={c.to ? undefined : 'page'}>
            {c.to ? (
              <Anchor
                href={c.to}
                go={() => navigate({ to: c.to ?? '/', search: c.search })}
              >
                {c.label}
              </Anchor>
            ) : (
              <b>{c.label}</b>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
