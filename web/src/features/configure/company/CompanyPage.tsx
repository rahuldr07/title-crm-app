import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { useSession } from '@/domain/auth/SessionProvider'
import { COTABS } from '@/data/org'
import { CompanyTab } from '@/features/configure/company/tabs/CompanyTab'
import { ClientsTab } from '@/features/configure/company/tabs/ClientsTab'
import { DepartmentsTab } from '@/features/configure/company/tabs/DepartmentsTab'
import { RolesTab } from '@/features/configure/company/tabs/RolesTab'
import { WorkflowTab } from '@/features/configure/company/tabs/WorkflowTab'
import { SlaTab } from '@/features/configure/company/tabs/SlaTab'
import { PayrollTab } from '@/features/configure/company/tabs/PayrollTab'

const TABS = COTABS.filter((t) => t !== 'Staff')

function Company() {
  const { tenant } = useSession()

  const search = useSearch({ from: '/settings/$section' })

  const go = useGo()
  const tab = search.tab && TABS.includes(search.tab) ? search.tab : TABS[0]
  const setTab = (next: string) => go({ to: '/settings/$section', params: { section: 'company' }, search: { tab: next } })

  return (
    <>
      <PageHead band title="Company" tabs={<Tabs id="company" tabs={TABS} value={tab} onChange={setTab} />} />

      <TabPanel id="company" index={TABS.indexOf(tab)}>
        {tab === 'Company' ? <CompanyTab plan={tenant.plan} /> : null}

        {tab === 'Clients' ? <ClientsTab /> : null}

        {tab === 'Departments' ? <DepartmentsTab onOpenStaff={() => go({ to: '/people' })} /> : null}

        {tab === 'Roles' ? <RolesTab /> : null}

        {tab === 'Workflow' ? <WorkflowTab /> : null}

        {tab === 'Turnaround & SLA' ? <SlaTab sub={search.sub} onSub={(s) => go({ to: '/settings/$section', params: { section: 'company' }, search: { tab, sub: s } })} /> : null}

        {tab === 'Payroll' ? <PayrollTab /> : null}
      </TabPanel>
    </>
  )
}

export default function CompanyRoute() {
  return (
    <RequireCap cap="people">
      <ErrorBoundary what="Company">
        <Company />
      </ErrorBoundary>
    </RequireCap>
  )
}
