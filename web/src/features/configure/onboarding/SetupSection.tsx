import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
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
  useStoreSlice(companyStore, (c) => c)
  useCoverage()
  useLeaveTypes()
  const { me } = useSession()
  const go = useGo()
  const steps = setupSteps(products)
  const left = steps.filter((x) => !x.done).length
  return (
    <SettingsSection title={left ? `${left} of ${steps.length} steps need a look` : `All ${steps.length} steps are in place`}>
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
                  onClick={() => (x.section ? go({ to: '/settings/$section', params: { section: x.section }, search: x.search ?? {} }) : go({ to: `/${x.route}`, search: x.search ?? {} }))}
                >
                  {x.done ? 'Review' : 'Fix'}
                </Btn>
              }
            />
          ))}
        </List>
      </Card>
    </SettingsSection>
  )
}

export default function SetupSection() {
  return (
    <RequireCap cap="people">
      <SetUp />
    </RequireCap>
  )
}
