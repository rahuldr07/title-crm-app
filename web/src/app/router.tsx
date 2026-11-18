import { ordersSearch } from '@/features/production/orders/ordersSearch'
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
} from '@tanstack/react-router'
import { AppShell } from './AppShell'
import { RouteError } from './RouteError'
import { NotFound } from './NotFound'
import { RoutePending } from './RoutePending'
import { useDateFormat } from '@/shared/hooks/useDateFormat'
import { safeNext } from '@/shared/lib/nextPath'
import { LookContext } from '@/shared/ui/look'

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
})

type Load = Parameters<typeof lazyRouteComponent>[0]

function page(load: Load, look?: 'classic') {
  const Screen = lazyRouteComponent(load)
  function Page() {
    useDateFormat()
    if (look) {
      return (
        <LookContext.Provider value={look}>
          <div data-look={look} className="contents">
            <Screen />
          </div>
        </LookContext.Provider>
      )
    }
    return <Screen />
  }
  const { preload } = Screen
  return preload ? Object.assign(Page, { preload }) : Page
}

const screen = <P extends string>(path: P, load: Load) =>
  createRoute({ getParentRoute: () => rootRoute, path, component: page(load) })

const routeTree = rootRoute.addChildren([
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    beforeLoad: () => {
      throw redirect({ to: '/dash' })
    },
  }),

  screen('/dash', () => import('@/features/production/dashboard/DashboardPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/orders',
    validateSearch: ordersSearch,
    component: page(() => import('@/features/production/orders/OrdersPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/orders/new',
    validateSearch: (s: Record<string, unknown>): { mail?: string } =>
      typeof s.mail === 'string' ? { mail: s.mail } : {},
    component: page(() => import('@/features/production/orders/NewOrderPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/orders/$orderId',
    remountDeps: ({ params }) => params.orderId,
    validateSearch: (s: Record<string, unknown>): { tab?: string } =>
      typeof s.tab === 'string' ? { tab: s.tab } : {},
    component: page(() => import('@/features/production/orders/detail/OrderDetailPage')),
  }),
  screen('/mywork', () => import('@/features/production/my-work/MyWorkPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/team',
    validateSearch: (s: Record<string, unknown>): { view?: string } =>
      typeof s.view === 'string' ? { view: s.view } : {},
    component: page(() => import('@/features/production/assignment/TeamPage')),
  }),
  screen('/mypay', () => import('@/features/hrms/payslips/MyPayslipsPage')),
  screen('/myperf', () => import('@/features/production/my-performance/MyPerformancePage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/assign',
    validateSearch: (s: Record<string, unknown>): { tab?: string } =>
      typeof s.tab === 'string' ? { tab: s.tab } : {},
    beforeLoad: ({ search }) => {
      if (search.tab === 'Desk') throw redirect({ to: '/team' })
    },
    component: page(() => import('@/features/production/assignment/AssignmentPage')),
  }),
  screen('/intake', () => import('@/features/production/intake/IntakePage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/commitment',
    validateSearch: (s: Record<string, unknown>): { order?: string; tab?: string } => ({
      ...(typeof s.order === 'string' ? { order: s.order } : {}),
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
    }),
    component: page(() => import('@/features/production/commitment/CommitmentReportPage'), 'classic'),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/leads',
    validateSearch: (s: Record<string, unknown>): { view?: string } => (typeof s.view === 'string' ? { view: s.view } : {}),
    component: page(() => import('@/features/business/leads/LeadsPage')),
  }),
  screen('/leads/new', () => import('@/features/business/leads/NewLeadPage')),
  screen('/leads/$leadId', () => import('@/features/business/leads/detail/LeadDetailPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/billing',
    validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s.tab === 'string' ? { tab: s.tab } : {}),
    component: page(() => import('@/features/business/invoicing/InvoicingPage')),
  }),
  screen('/clients', () => import('@/features/business/clients/ClientsPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/clients/$clientCode',
    validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s.tab === 'string' ? { tab: s.tab } : {}),
    component: page(() => import('@/features/business/clients/detail/ClientDetailPage')),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/attend',
    validateSearch: (s: Record<string, unknown>): { tab?: string; m?: string; late?: string } => ({
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
      ...(typeof s.m === 'string' ? { m: s.m } : {}),
      ...(typeof s.late === 'string' ? { late: s.late } : {}),
    }),
    component: page(() => import('@/features/hrms/attendance/AttendancePage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/leave',
    validateSearch: (s: Record<string, unknown>): { tab?: string; pill?: string; apply?: string } => ({
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
      ...(typeof s.pill === 'string' ? { pill: s.pill } : {}),
      ...(typeof s.apply === 'string' ? { apply: s.apply } : {}),
    }),
    component: page(() => import('@/features/hrms/leave/LeavePage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/leave/calendar',
    validateSearch: (s: Record<string, unknown>): { d?: string } =>
      typeof s.d === 'string' ? { d: s.d } : {},
    component: lazyRouteComponent(() => import('@/features/hrms/leave/LeaveCalendarPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/payroll',
    validateSearch: (s: Record<string, unknown>): { tab?: string; m?: string } => ({
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
      ...(typeof s.m === 'string' ? { m: s.m } : {}),
    }),
    component: page(() => import('@/features/hrms/payroll/PayrollPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/payslips',
    validateSearch: (s: Record<string, unknown>): { tab?: string; m?: string; p?: string } => ({
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
      ...(typeof s.m === 'string' ? { m: s.m } : {}),
      ...(typeof s.p === 'string' ? { p: s.p } : {}),
    }),
    component: page(() => import('@/features/hrms/payslips/PayslipsPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/payslips/$personId',
    validateSearch: (s: Record<string, unknown>): { m?: string } =>
      typeof s.m === 'string' ? { m: s.m } : {},
    component: page(() => import('@/features/hrms/payslips/detail/PayslipDetailPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/hiring',
    validateSearch: (s: Record<string, unknown>): { job?: string } => (typeof s.job === 'string' ? { job: s.job } : {}),
    component: page(() => import('@/features/hrms/recruitment/RecruitmentPage')),
  }),
  screen('/petty', () => import('@/features/hrms/petty-cash/PettyCashPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/loans',
    validateSearch: (s: Record<string, unknown>): { pill?: string } => (typeof s.pill === 'string' ? { pill: s.pill } : {}),
    component: page(() => import('@/features/hrms/loans/LoansPage')),
  }),
  screen('/loans/new', () => import('@/features/hrms/loans/NewLoanPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/loans/$loanId',
    validateSearch: (s: Record<string, unknown>): { tab?: string } =>
      typeof s.tab === 'string' ? { tab: s.tab } : {},
    component: page(() => import('@/features/hrms/loans/detail/LoanDetailPage')),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/counties',
    validateSearch: (s: Record<string, unknown>): { f?: string } =>
      typeof s.f === 'string' ? { f: s.f } : {},
    component: page(() => import('@/features/reference/counties/CountiesPage')),
  }),
  screen('/linkcheck', () => import('@/features/reference/link-monitor/LinkMonitorPage')),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/reports',
    validateSearch: (
      s: Record<string, unknown>,
    ): {
      tab?: string | undefined
      sw?: string | undefined
      dw?: string | undefined
      focus?: string | undefined
      range?: string | number | undefined
      day?: string | undefined
    } => {
      const text = (v: unknown) => (typeof v === 'string' ? v : undefined)
      const range = typeof s.range === 'number' ? s.range : text(s.range)
      return { tab: text(s.tab), range, day: text(s.day), sw: text(s.sw), dw: text(s.dw), focus: text(s.focus) }
    },
    component: page(() => import('@/features/insight/reports/ReportsPage')),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/staff/$personId',
    validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s.tab === 'string' ? { tab: s.tab } : {}),
    component: page(() => import('@/features/configure/people/detail/PersonDetailPage')),
  }),

  screen('/integ', () => import('@/features/configure/integrations/IntegrationsPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/company',
    validateSearch: (s: Record<string, unknown>): { tab?: string; sub?: string; add?: string } => ({
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
      ...(typeof s.sub === 'string' ? { sub: s.sub } : {}),
      ...(typeof s.add === 'string' ? { add: s.add } : {}),
    }),
    component: page(() => import('@/features/configure/company/CompanyPage')),
  }),
  screen('/roles/$roleId', () => import('@/features/configure/company/detail/RoleDetailPage')),
  screen('/onboard', () => import('@/features/configure/onboarding/OnboardingPage')),
  screen('/platform', () => import('@/features/platform/PlatformPage')),
  screen('/security', () => import('@/features/auth/security/SecurityPage')),
  screen('/settings/appearance', () => import('@/features/configure/settings/AppearancePage')),
  ...(import.meta.env.DEV ? [screen('/gallery', () => import('./Gallery'))] : []),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/signin',
    validateSearch: (search: Record<string, unknown>): { next?: string } => {
      const next = safeNext(search.next)
      return next ? { next } : {}
    },
    component: page(() => import('@/features/auth/sign-in/SignInPage')),
  }),
  ...(
    [
      ['/invite', 'InvitePage'],
      ['/reset-password', 'ResetPage'],
      ['/recover', 'RecoverPage'],
      ['/forgot-password', 'ForgotPage'],
    ] as const
  ).map(([path, name]) =>
    screen(path, () => import('@/features/auth/sign-in/LinkPages').then((m) => ({ default: m[name] }))),
  ),
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultErrorComponent: RouteError,
  defaultPendingComponent: RoutePending,
  defaultPendingMs: 300,
  scrollRestoration: false,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
