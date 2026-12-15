import { billingSearch } from '@/features/business/invoicing/billingSearch'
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
import { MOVED_PATHS } from './redirects'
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

const searched = <P extends string, K extends string>(path: P, load: Load, ...keys: K[]) =>
  createRoute({ getParentRoute: () => rootRoute, path, validateSearch: texts(...keys), component: page(load) })

const host = <P extends HostPath, K extends string>(path: P, ...keys: K[]) =>
  createRoute({ getParentRoute: () => rootRoute, path, validateSearch: texts(...keys), component: hosted(path) })

const chatPage: Load = () => import('@/features/chat').then((m) => ({ default: m.ChatPage }))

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
    component: page(() => import('@/features/production/orders/NewOrderPage')),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/orders/$orderId',
    remountDeps: ({ params }) => params.orderId,
    validateSearch: texts('tab'),
    component: page(() => import('@/features/production/orders/detail/OrderDetailPage')),
  }),
  searched('/mywork', () => import('@/features/production/my-work/MyWorkPage'), 'part'),
  searched('/team', () => import('@/features/production/assignment/TeamPage'), 'tab', 'view', 'part'),
  screen('/orders/inbox', () => import('@/features/production/orders/inbox/InboxPage')),
  screen('/orders/$orderId/form', () => import('@/features/production/orders/FormWindow')),
  screen('/orders/inbox/$draftId/form', () => import('@/features/production/orders/FormWindow')),
  createRoute({ getParentRoute: () => rootRoute, path: '/commitment', validateSearch: texts('order', 'tab'), component: page(() => import('@/features/production/commitment/CommitmentReportPage'), 'classic') }),

  screen('/clients/prospects/$leadId', () => import('@/features/business/clients/detail/LeadDetailPage')),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/billing',
    validateSearch: billingSearch,
    component: page(() => import('@/features/business/invoicing/BillingPage')),
  }),
  searched('/billing/$invoiceId', () => import('@/features/business/invoicing/InvoicePage'), 'client', 'm'),
  searched('/clients', () => import('@/features/business/clients/ClientsPage'), 'view', 'add', 'part'),
  searched('/clients/$clientCode', () => import('@/features/business/clients/detail/ClientDetailPage'), 'tab'),

  searched('/time', () => import('@/features/hrms/attendance/AttendancePage'), 'tab', 'm', 'late'),
  host('/payroll', 'part', 'tab', 'm', 'p', 'pill'),
  host('/me/time', 'part', 'tab', 'pill', 'apply', 'd'),
  host('/me/pay', 'part', 'pill', 'ask'),
  screen('/me/profile', () => import('@/features/configure/people/MyProfilePage')),
  searched('/payslips/$personId', () => import('@/features/hrms/payslips/detail/PayslipDetailPage'), 'm'),
  searched('/hiring', () => import('@/features/hrms/recruitment/RecruitmentPage'), 'job', 'tab'),
  searched('/performance', () => import('@/features/hrms/performance/PerformancePage'), 'tab', 'p'),
  screen('/petty', () => import('@/features/hrms/petty-cash/PettyCashPage')),
  searched('/me/pay/loans/$loanId', () => import('@/features/hrms/loans/detail/LoanDetailPage'), 'tab'),

  searched('/counties', () => import('@/features/reference/counties/CountiesPage'), 'f', 'c'),

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/reports',
    validateSearch: (
      s: Record<string, unknown>,
    ): {
      tab?: string | undefined
      sub?: string | undefined
      sw?: string | undefined
      dw?: string | undefined
      focus?: string | undefined
      range?: string | number | undefined
      day?: string | undefined
    } => {
      const text = (v: unknown) => (typeof v === 'string' ? v : undefined)
      const range = typeof s.range === 'number' ? s.range : text(s.range)
      return { tab: text(s.tab), sub: text(s.sub), range, day: text(s.day), sw: text(s.sw), dw: text(s.dw), focus: text(s.focus) }
    },
    component: page(() => import('@/features/insight/reports/ReportsPage')),
  }),

  searched('/people/$personId', () => import('@/features/configure/people/detail/PersonDetailPage'), 'tab'),

  searched('/people', () => import('@/features/configure/people/PeoplePage'), 'add', 'view'),
  searched('/approvals', () => import('@/features/hrms/approvals/ApprovalsPage'), 'kind'),
  screen('/chat', chatPage),
  screen('/chat/$id', chatPage),
  screen('/roles/$roleId', () => import('@/features/configure/company/detail/RoleDetailPage')),
  screen('/platform', () => import('@/features/platform/PlatformPage')),
  screen('/security', () => import('@/features/auth/security/SecurityPage')),
  screen('/settings', () => import('./SettingsPage')),
  searched('/settings/$section', () => import('./SettingsPage'), 'tab', 'sub'),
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
  defaultPendingMs: 0,
  defaultPendingMinMs: 0,
  scrollRestoration: false,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
