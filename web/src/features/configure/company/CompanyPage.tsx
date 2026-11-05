import { useEffect, useRef } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { log } from '@/shared/lib/log'
import { useGo } from '@/shared/hooks/useGo'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { useSession } from '@/domain/auth/SessionProvider'
import { useProfile } from '@/domain/company/company'
import { COTABS } from '@/data/org'
import { CompanyTab } from '@/features/configure/company/tabs/CompanyTab'
import { StaffTab } from '@/features/configure/company/tabs/StaffTab'
import { ClientsTab } from '@/features/configure/company/tabs/ClientsTab'
import { DepartmentsTab } from '@/features/configure/company/tabs/DepartmentsTab'
import { RolesTab } from '@/features/configure/company/tabs/RolesTab'
import { WorkflowTab } from '@/features/configure/company/tabs/WorkflowTab'
import { SlaTab } from '@/features/configure/company/tabs/SlaTab'
import { PayrollTab } from '@/features/configure/company/tabs/PayrollTab'

function Company() {
  const { tenant, can, account } = useSession()
  const profile = useProfile()
  const companyName = account?.company_name ?? profile.name

  const search = useSearch({ from: '/company' })

  const go = useGo()
  const tab = search.tab && COTABS.includes(search.tab) ? search.tab : COTABS[0]
  const setTab = (next: string) => go({ to: '/company', search: { tab: next } })
  const navigate = useNavigate()
  const { editStaff } = useStaffEditor()
  const adding = useRef(false)
  useEffect(() => {
    if (search.add !== 'staff' || adding.current) return
    adding.current = true
    navigate({ to: '/company', search: { tab: 'Staff' }, replace: true })
      .then(() => editStaff())
      .catch((error: unknown) => log.error('Navigation failed', error))
      .finally(() => {
        adding.current = false
      })
  }, [search.add, navigate, editStaff])

  return (
    <>
      <PageHead
        title="Company"
        sub={companyName}
      />

      <Tabs tabs={COTABS} value={tab} onChange={setTab}>
        {tab === 'Company' ? <CompanyTab plan={tenant.plan} /> : null}

        {tab === 'Staff' ? (
          <StaffTab tenantName={companyName} onOpenRoles={() => setTab('Roles')} />
        ) : null}

        {tab === 'Clients' ? <ClientsTab /> : null}

        {tab === 'Departments' ? <DepartmentsTab onOpenStaff={() => setTab('Staff')} /> : null}

        {tab === 'Roles' ? (
          <RolesTab tenantName={companyName} isAdmin={can('all')} onOpenStaff={() => setTab('Staff')} />
        ) : null}

        {tab === 'Workflow' ? <WorkflowTab /> : null}

        {tab === 'Turnaround & SLA' ? <SlaTab sub={search.sub} onSub={(s) => go({ to: '/company', search: { tab, sub: s } })} /> : null}

        {tab === 'Payroll' ? <PayrollTab /> : null}
      </Tabs>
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
