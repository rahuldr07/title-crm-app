import { ordersSearch } from '@/features/production/orders/ordersSearch'
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '@tanstack/react-router'
import { AppShell } from './AppShell'
import { RouteError } from './RouteError'
import { NotFound } from './NotFound'
import { RoutePending } from './RoutePending'
import { useDateFormat } from '@/shared/hooks/useDateFormat'
import { safeNext } from '@/shared/lib/nextPath'
import { LookContext } from '@/shared/ui/look'
import { hosted } from './Hosted'
import { moved } from './Moved'
import { MOVED_PATHS } from './moved'
import type { HostPath, Load } from './parts'

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
})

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

const texts =
  <K extends string>(...keys: K[]) =>
  (s: Record<string, unknown>): Partial<Record<K, string>> =>
    Object.fromEntries(keys.flatMap((k) => (typeof s[k] === 'string' ? [[k, s[k]]] : []))) as Partial<Record<K, string>>

const host = <P extends HostPath, K extends string>(path: P, ...keys: K[]) =>
  createRoute({ getParentRoute: () => rootRoute, path, validateSearch: texts(...keys), component: hosted(path) })

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: moved('/') }),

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
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/mywork',
    validateSearch: texts('part'),
    component: page(() => import('@/features/production/my-work/MyWorkPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/team',
    validateSearch: texts('tab', 'view', 'part'),
    component: page(() => import('@/features/production/assignment/TeamPage')),
  }),
  screen('/orders/inbox', () => import('@/features/production/orders/inbox/InboxPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/commitment',
    validateSearch: (s: Record<string, unknown>): { order?: string; tab?: string } => ({
      ...(typeof s.order === 'string' ? { order: s.order } : {}),
      ...(typeof s.tab === 'string' ? { tab: s.tab } : {}),
    }),
    component: page(() => import('@/features/production/commitment/CommitmentReportPage'), 'classic'),
  }),

  screen('/leads/new', () => import('@/features/business/leads/NewLeadPage')),
  screen('/clients/prospects/$leadId', () => import('@/features/business/leads/detail/LeadDetailPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/billing',
    validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s.tab === 'string' ? { tab: s.tab } : {}),
    component: page(() => import('@/features/business/invoicing/InvoicingPage')),
  }),
  host('/clients', 'part', 'view'),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/clients/$clientCode',
    validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s.tab === 'string' ? { tab: s.tab } : {}),
    component: page(() => import('@/features/business/clients/detail/ClientDetailPage')),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/time',
    validateSearch: texts('tab', 'm', 'late'),
    component: page(() => import('@/features/hrms/attendance/AttendancePage')),
  }),
  host('/payroll', 'part', 'tab', 'm', 'p'),
  host('/me/time', 'part', 'tab', 'pill', 'apply', 'd'),
  host('/me/pay', 'part', 'pill'),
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
  screen('/loans/new', () => import('@/features/hrms/loans/NewLoanPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/me/pay/loans/$loanId',
    validateSearch: (s: Record<string, unknown>): { tab?: string } =>
      typeof s.tab === 'string' ? { tab: s.tab } : {},
    component: page(() => import('@/features/hrms/loans/detail/LoanDetailPage')),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/counties',
    validateSearch: texts('f', 'c'),
    component: page(() => import('@/features/reference/counties/CountiesPage')),
  }),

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
    path: '/people/$personId',
    validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s.tab === 'string' ? { tab: s.tab } : {}),
    component: page(() => import('@/features/configure/people/detail/PersonDetailPage')),
  }),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/people',
    validateSearch: texts('add'),
    component: page(() => import('@/features/configure/company/PeoplePage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/approvals',
    validateSearch: texts('kind'),
    component: page(() => import('@/features/hrms/approvals/ApprovalsPage')),
  }),
  screen('/roles/$roleId', () => import('@/features/configure/company/detail/RoleDetailPage')),
  screen('/platform', () => import('@/features/platform/PlatformPage')),
  screen('/security', () => import('@/features/auth/security/SecurityPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings/$section',
    validateSearch: texts('tab', 'sub'),
    component: page(() => import('./SettingsPage')),
  }),
  ...MOVED_PATHS.map((path) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path,
      validateSearch: texts('tab', 'sub', 'add', 'm', 'late', 'pill', 'apply', 'd', 'p', 'view'),
      component: moved(path),
    }),
  ),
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
