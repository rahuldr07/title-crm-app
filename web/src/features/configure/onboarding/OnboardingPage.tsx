import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { RequireCap } from '@/shared/ui/RequireCap'
import { setupSteps } from '@/domain/company/setup'
import { useProducts } from '@/domain/clients/clientBook'
import { useStoreSlice } from '@/shared/lib/store'
import { companyStore } from '@/domain/company/companyStore'
import { useCoverage } from '@/domain/counties/counties'
import { useLeaveTypes } from '@/domain/leave/leaveStore'
import { mayVisit } from '@/domain/auth/permissions'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'

function SetUp() {
  const products = useProducts()
  const name = useStoreSlice(companyStore, (c) => c.profile.name)
  useStoreSlice(companyStore, (c) => c)
  useCoverage()
  useLeaveTypes()
  const { me } = useSession()
  const go = useGo()
  const steps = setupSteps(products)
  const left = steps.filter((x) => !x.done).length
  return (
    <>
      <PageHead
        band
        title={`Set up ${name}`}
        sub={left ? `${left} of ${steps.length} steps need a look` : `All ${steps.length} steps are in place`}
      />
      <Card>
        <List bare>
          {steps.map((x) => (
            <ListItem
              key={x.key}
              icon={
                <Chip kind={x.done ? 'v' : 'r'} plain>
                  <span aria-hidden="true">{x.done ? '✓' : '!'}</span>
                  <span className="sr-only">{x.done ? 'In place' : 'Needs a look'}</span>
                </Chip>
              }
              title={x.title}
              detail={x.detail}
              right={
                <Btn
                  variant={x.done ? 'outline' : 'primary'}
                  size="sm"
                  disabled={!mayVisit(me, x.route)}
                  why="Your role cannot open this screen."
                  aria-label={`${x.done ? 'Review' : 'Fix'} ${x.title}`}
                  onClick={() => go({ to: `/${x.route}`, search: x.tab ? { tab: x.tab, ...(x.sub ? { sub: x.sub } : {}) } : {} })}
                >
                  {x.done ? 'Review' : 'Fix'}
                </Btn>
              }
            />
          ))}
        </List>
      </Card>
    </>
  )
}

export default function OnboardingRoute() {
  return (
    <RequireCap cap="people">
      <SetUp />
    </RequireCap>
  )
}
