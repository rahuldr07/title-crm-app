import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useRouterState } from '@tanstack/react-router'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { BottomNav } from './BottomNav'
import { CommandPalette } from './CommandPalette'
import { ShortcutHelp } from './ShortcutHelp'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { ModalGuard, useUi, type ModalSpec } from '@/shared/ui/UiProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { RequireAuth } from './RequireAuth'
import { LockScreen } from './LockScreen'
import { ImpersonationBanner } from './ImpersonationBanner'
import { TenantScope } from './TenantScope'
import { focusablesIn } from '@/shared/ui/focusTrap'
import { useDrawer } from './useDrawer'
import { IconButton } from '@/shared/ui/Button'
import { Anchor } from '@/shared/ui/Anchor'
import { useCoverageServer } from '@/domain/counties/useCoverageServer'
import { useBookServer } from '@/domain/clients/useBookServer'
import { useSlaServer } from '@/domain/sla/useSlaServer'
import { useOrdersServer } from '@/domain/orders/useOrdersServer'
import { useStaffServer } from '@/domain/people/useStaffServer'
import { useInvoicesServer } from '@/domain/invoices/useInvoicesServer'
import { useLeadsServer } from '@/domain/leads/useLeadsServer'
import { useReportsServer } from '@/domain/reports/useReportsServer'
import { useAttendanceServer } from '@/domain/attendance/useAttendanceServer'
import { useLeaveServer } from '@/domain/leave/useLeaveServer'
import { useLoansServer } from '@/domain/loans/useLoansServer'
import { usePettyServer } from '@/domain/pettyCash/usePettyServer'
import { useHiringServer } from '@/domain/recruitment/useHiringServer'
import { usePayrollServer } from '@/domain/payroll/usePayrollServer'
import { useNotificationsServer } from '@/domain/notifications/useNotificationsServer'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { setLogContext } from '@/shared/lib/log'
import { Toaster } from '@/shared/ui/primitives/sonner'
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/primitives/dialog'
import { Sheet, SheetContent } from '@/shared/ui/primitives/sheet'
import { TooltipProvider } from '@/shared/ui/primitives/tooltip'

const routeIdOf = (pathname: string) => pathname.split('/').filter(Boolean)[0] ?? 'dash'

function Modal({ spec, open, onClose }: { spec: ModalSpec; open: boolean; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const shown = useRef(spec.title)
  useEffect(() => {
    if (shown.current === spec.title) return
    shown.current = spec.title
    const box = body.current
    const content = box?.parentElement
    if (box && content) (focusablesIn(box)[0] ?? content).focus()
  }, [spec.title])
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          e.preventDefault()
          const box = body.current
          if (box) (focusablesIn(box)[0] ?? box.parentElement)?.focus()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          opener.current?.focus()
        }}
      >
        <div className="flex items-center border-b border-hair px-5.5 py-5">
          <DialogTitle>{spec.title}</DialogTitle>
          <IconButton
            className="ml-auto grid size-[30px] place-items-center rounded-md text-h2 text-ink hover:bg-bg"
            onClick={onClose}
            label="Close"
          >
            ×
          </IconButton>
        </div>
        <div className="px-5.5 py-5" ref={body}>
          {spec.body}
        </div>
        {spec.footer ? (
          <div className="flex justify-end gap-2 rounded-b-lg border-t border-hair bg-tint px-5.5 py-4">
            {spec.footer}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function Modals() {
  const { modal, layers, guard, closeModal } = useUi()
  const [shown, setShown] = useState(modal)
  if (modal && modal !== shown) setShown(modal)
  return (
    <>
      {shown ? (
        <ModalGuard value={guard}>
          <Modal spec={shown} open={modal !== null} onClose={closeModal} />
        </ModalGuard>
      ) : null}
      {layers.map((layer, i) => (
        <Modal key={i} spec={layer} open onClose={layer.close} />
      ))}
    </>
  )
}

const LINK_ROUTES = new Set(['/invite', '/reset-password', '/recover', '/forgot-password'])

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const current = routeIdOf(pathname)
  const { authState, setNavOpen, tenant, can } = useSession()
  const { openModal, closeAll } = useUi()
  useCoverageServer()
  useBookServer()
  useSlaServer()
  useOrdersServer()
  useStaffServer()
  useInvoicesServer()
  useLeadsServer()
  useReportsServer()
  useNotificationsServer()
  useAttendanceServer()
  useLeaveServer()
  useLoansServer()
  usePettyServer()
  useHiringServer()
  usePayrollServer()
  const main = useRef<HTMLElement>(null)
  const { drawer, burger, setOpen } = useDrawer()
  const [palette, setPalette] = useState(false)
  const more = useRef<HTMLButtonElement | null>(null)

  const shown = useRef(pathname)
  const arrived = useRef(false)

  useEffect(() => {
    setLogContext({ route: pathname })
  }, [pathname])

  useEffect(() => {
    window.scrollTo(0, 0)
    setNavOpen(false)
    if (shown.current !== pathname) {
      shown.current = pathname
      arrived.current = true
    }
    const el = main.current
    if (!el) return
    el.classList.remove('anim')
    void el.offsetWidth
    el.classList.add('anim')
  }, [pathname, setNavOpen])

  useEffect(() => {
    const el = main.current
    if (!arrived.current || drawer.open || !el) return
    arrived.current = false
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [pathname, drawer.open])

  const signedIn = (authState === 'authenticated' || authState === 'demo' || authState === 'locked') && !LINK_ROUTES.has(pathname)
  const locked = authState === 'locked'
  const wasLocked = useRef(false)

  useEffect(() => {
    if (locked && !wasLocked.current) {
      closeAll()
      setPalette(false)
      setOpen(false)
    }
    wasLocked.current = locked
  }, [locked, closeAll, setOpen])

  const help = useCallback(() => openModal({ title: 'Keyboard shortcuts', body: <ShortcutHelp /> }), [openModal])
  useShortcuts(signedIn && !locked ? { '?': help } : {})
  useTitlePart('workspace', signedIn ? tenant.name : undefined)
  const bottomNav = drawer.offCanvas && !can('all')
  const side = <Sidebar current={current} drawer={drawer} onClose={() => setOpen(false)} />

  return (
    <TooltipProvider>
      <RequireAuth>
        {signedIn ? (
          <div className="app">
            <div className="contents" inert={locked}>
            <Anchor
              href="#main"
              className="skip"
              onClick={(e) => {
                e.preventDefault()
                main.current?.focus()
              }}
            >
              Skip to content
            </Anchor>
            {drawer.offCanvas ? (
              <Sheet open={drawer.open} onOpenChange={setOpen}>
                <SheetContent
                  title="Navigation"
                  onCloseAutoFocus={(e) => {
                    e.preventDefault()
                    if (document.activeElement === document.body) (more.current ?? burger.current)?.focus()
                    more.current = null
                  }}
                >
                  {side}
                </SheetContent>
              </Sheet>
            ) : (
              side
            )}
            <div className="main" inert={drawer.open}>
              <ImpersonationBanner />
              <TopBar
                current={current}
                drawer={drawer}
                burger={burger}
                onToggle={() => setOpen(!drawer.open)}
                onSearch={() => setPalette(true)}
              />
              <main
                className={bottomNav ? 'wrap anim pb-[calc(--spacing(27)+env(safe-area-inset-bottom))]' : 'wrap anim'}
                id="main"
                ref={main}
                tabIndex={-1}
              >
                <TenantScope>
                  <Outlet />
                </TenantScope>
              </main>
              {bottomNav ? <BottomNav
                  current={current}
                  onMore={(el) => {
                    more.current = el
                    setOpen(true)
                  }}
                /> : null}
            </div>
            <CommandPalette open={palette && !locked} onOpenChange={setPalette} landing={main} onHelp={help} enabled={!locked} />
            </div>
            {locked ? <LockScreen /> : null}
          </div>
        ) : (
          <div className="authshell">
            <main className="wrap" id="main" ref={main} tabIndex={-1}>
              <Outlet />
            </main>
          </div>
        )}
        <Modals />
        <Toaster lift={bottomNav} />
      </RequireAuth>
    </TooltipProvider>
  )
}
