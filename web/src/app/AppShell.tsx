import { Suspense, lazy, useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ComponentType } from 'react'
import { Outlet, useRouterState } from '@tanstack/react-router'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { BottomNav } from './BottomNav'
import { Trail } from './Trail'
import { barFor, whoOf } from '@/domain/auth/menu'
import { CommandPalette } from './CommandPalette'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { ModalGuard, useUi, type ModalSpec } from '@/shared/ui/UiProvider'
import type { Toast } from '@/shared/ui/toasts'
import { useSession } from '@/domain/auth/SessionProvider'
import { RequireAuth } from './RequireAuth'
import { ImpersonationBanner } from './ImpersonationBanner'
import { TenantScope } from './TenantScope'
import { focusablesIn } from '@/shared/ui/focusTrap'
import { useDrawer } from './useDrawer'
import { itemAt } from '@/shared/lib/navMenu'
import { useLoanOwners } from '@/domain/loans/loanOwners'
import { Anchor } from '@/shared/ui/Anchor'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { log, setLogContext } from '@/shared/lib/log'
import { Dialog, DialogContent } from '@/shared/ui/primitives/dialog'
import { DialogTop } from '@/shared/ui/DialogParts'
import { Sheet, SheetContent } from '@/shared/ui/primitives/sheet'
import { TooltipProvider } from '@/shared/ui/primitives/tooltip'
import { CHAT_PANEL_ID, toggleChat, useChatPanel } from '@/domain/chat/chatPanel'
import { useGo } from '@/shared/hooks/useGo'
import { useChatMode } from './chatMode'
import type { ChatPanel as ChatPanelView } from '@/features/chat'

const LockScreen = lazy(() => import('./LockScreen'))
const AutoTip = lazy(() => import('@/shared/ui/AutoTip').then((m) => ({ default: m.AutoTip })))
const ServerSync = lazy(() => import('./ServerSync'))
const ChatSync = lazy<ComponentType<{ toast: Toast }>>(() =>
  import('./ChatSync').catch((reason: unknown) => {
    log.error('The chat badge could not load', reason)
    return { default: () => null }
  }),
)
const ChatPanel = lazy<ComponentType<ComponentProps<typeof ChatPanelView>>>(() =>
  import('@/features/chat').then(
    (m) => ({ default: m.ChatPanel }),
    (reason: unknown) => {
      log.error('The chat panel could not load', reason)
      return { default: () => null }
    },
  ),
)
const ShortcutHelp = lazy(() => import('./ShortcutHelp'))
const ConfirmDialog = lazy(() => import('@/shared/ui/ConfirmDialog'))
const Toaster = lazy(() =>
  import('@/shared/ui/primitives/sonner').catch((reason: unknown) => {
    log.error('The toaster could not load', reason)
    return { default: () => <></> }
  }),
)

function Modal({ spec, open, onClose }: { spec: ModalSpec; open: boolean; onClose: () => void }) {
  const { busy } = useUi()
  const body = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const shown = useRef(spec.title)
  const describedBy = useId()
  useEffect(() => {
    if (shown.current === spec.title) return
    shown.current = spec.title
    const box = body.current
    const content = box?.parentElement
    if (box && content) (focusablesIn(box)[0] ?? content).focus()
  }, [spec.title])
  const close = () => !busy && onClose()
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        size={spec.size ?? 'md'}
        aria-describedby={spec.description ? describedBy : undefined}
        aria-busy={busy || undefined}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onInteractOutside={(e) => busy && e.preventDefault()}
        onOpenAutoFocus={(e) => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          e.preventDefault()
          const box = body.current
          if (box) (focusablesIn(box).find((el) => !el.matches('[readonly]')) ?? box.parentElement)?.focus()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          const back = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('main')
          back?.focus()
        }}
      >
        <DialogTop intent={spec.intent} title={spec.title} description={spec.description} describedBy={describedBy} onClose={close} busy={busy} />
        <div ref={body} className="tf-dialog__body">
          {spec.body}
        </div>
        {spec.footer ? <div className="tf-dialog__footer">{spec.footer}</div> : null}
      </DialogContent>
    </Dialog>
  )
}

function Modals() {
  const { modal, asks, guard, closeModal } = useUi()
  const [shown, setShown] = useState(modal)
  const [epoch, setEpoch] = useState(0)
  if (modal && modal !== shown) {
    setShown(modal)
    if (asks.length) setEpoch(epoch + 1)
  }
  return (
    <>
      {shown ? (
        <ModalGuard value={guard}>
          <Modal key={epoch} spec={shown} open={modal !== null} onClose={closeModal} />
        </ModalGuard>
      ) : null}
      {asks.map((item) => (
        <Suspense key={item.id} fallback={null}>
          <ConfirmDialog spec={item.spec} opener={item.opener} onClose={item.close} />
        </Suspense>
      ))}
    </>
  )
}

const LINK_ROUTES = new Set(['/platform', '/invite', '/reset-password', '/recover', '/forgot-password'])
const ALONE = /^\/orders\/(inbox\/)?[^/]+\/form$/
const CHAT_ROUTE = /^\/chat(\/|$)/

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { authState, setNavOpen, tenant, me } = useSession()
  const loan = pathname.match(/^\/me\/pay\/loans\/([^/]+)/)?.[1]
  const owner = useLoanOwners()[loan ? decodeURIComponent(loan) : '']
  const onChat = CHAT_ROUTE.test(pathname)
  const current = onChat ? '/chat' : owner && owner !== me.id ? '' : (itemAt(pathname)?.to ?? '')
  const { openModal, closeAll, toast } = useUi()
  const main = useRef<HTMLElement>(null)
  const { drawer, burger, setOpen } = useDrawer()
  const [palette, setPalette] = useState(false)
  const [notices, setNotices] = useState(false)
  const more = useRef<HTMLButtonElement | null>(null)
  const [rest, setRest] = useState(false)
  const [frame, setFrame] = useState<HTMLDivElement | null>(null)
  const mode = useChatMode(frame)
  const chat = useChatPanel()
  const [askChat, setAskChat] = useState(0)
  const navigate = useGo()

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
    el.classList.remove('is-entering')
    void el.offsetWidth
    el.classList.add('is-entering')
  }, [pathname, setNavOpen])

  useEffect(() => {
    const el = main.current
    if (!arrived.current || drawer.open || !el) return
    arrived.current = false
    const from = document.activeElement
    if (!el.contains(from) && !from?.closest(`#${CHAT_PANEL_ID}`)) el.focus({ preventScroll: true })
  }, [pathname, drawer.open])

  const signedIn = (authState === 'authenticated' || authState === 'demo' || authState === 'locked') && !LINK_ROUTES.has(pathname)
  const locked = authState === 'locked'
  const alone = signedIn && ALONE.test(pathname)
  const wasLocked = useRef(false)

  useEffect(() => {
    if (locked && !wasLocked.current) {
      closeAll()
      setPalette(false)
      setNotices(false)
      setOpen(false)
    }
    wasLocked.current = locked
  }, [locked, closeAll, setOpen])

  const help = useCallback(() => openModal({ title: 'Keyboard shortcuts', body: <Suspense fallback={null}><ShortcutHelp /></Suspense> }), [openModal])
  const onChatButton = useCallback(() => {
    if (mode === 'page' || onChat) {
      navigate({ to: '/chat' })
      return
    }
    if (!chat.open) setAskChat((n) => n + 1)
    toggleChat()
  }, [mode, onChat, chat.open, navigate])
  useShortcuts(signedIn && !locked ? { '?': help, c: onChatButton } : {})
  const chatShown = signedIn && !locked && chat.open && !onChat && mode !== 'page' ? mode : null
  useTitlePart('workspace', signedIn ? tenant.name : undefined)
  const bottomNav = drawer.offCanvas
  const side = <Sidebar current={current} drawer={drawer} onClose={() => setOpen(false)} skip={rest && drawer.offCanvas ? barFor(whoOf(me)) : []} />

  return (
    <TooltipProvider>
      <Suspense fallback={null}>
      <ServerSync />
      {signedIn ? (
        <Suspense fallback={null}>
          <ChatSync toast={toast} />
        </Suspense>
      ) : null}
      <RequireAuth>
        {signedIn && !alone ? (
          <div className="tf-app">
            <div className="contents" inert={locked}>
            <Anchor
              href="#main"
              className="tf-skip"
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
            <div className="tf-main" ref={setFrame} data-dock={chatShown === 'docked' || undefined} inert={drawer.open}>
              <ImpersonationBanner />
              <TopBar
                drawer={drawer}
                burger={burger}
                onToggle={() => {
                  setRest(false)
                  setOpen(!drawer.open)
                }}
                onSearch={() => setPalette(true)}
                onHelp={help}
                notices={notices && !locked}
                onNotices={setNotices}
                chatOpen={mode === 'page' || onChat ? undefined : !!chatShown}
                onChat={onChatButton}
              />
              <div className="tf-column">
                <main
                  className={bottomNav ? 'tf-content is-entering pb-[calc(var(--bar-h)+--spacing(13)+env(safe-area-inset-bottom))] has-[.tf-fill]:pb-[calc(var(--bar-h)+--spacing(4)+env(safe-area-inset-bottom))]' : 'tf-content is-entering'}
                  id="main"
                  ref={main}
                  tabIndex={-1}
                >
                  <Trail />
                  <TenantScope>
                    <Outlet />
                  </TenantScope>
                </main>
              </div>
              {chatShown ? (
                <Suspense fallback={null}>
                  <ChatPanel mode={chatShown} focus={askChat} />
                </Suspense>
              ) : null}
              {bottomNav ? <BottomNav
                  current={current}
                  onMore={(el) => {
                    more.current = el
                    setRest(true)
                    setOpen(true)
                  }}
                /> : null}
            </div>
            <CommandPalette open={palette && !locked} onOpenChange={setPalette} landing={main} onHelp={help} enabled={!locked} />
            </div>
            {locked ? <LockScreen /> : null}
          </div>
        ) : (
          <div className="tf-bare">
            <main id="main" ref={main} tabIndex={-1} inert={alone && locked}>
              {alone ? (
                <TenantScope>
                  <Outlet />
                </TenantScope>
              ) : (
                <Outlet />
              )}
            </main>
            {alone && locked ? <LockScreen /> : null}
          </div>
        )}
        <Modals />
        <Suspense fallback={null}>
          <AutoTip />
        </Suspense>
        <Suspense fallback={null}>
          <Toaster lift={bottomNav} />
        </Suspense>
      </RequireAuth>
      </Suspense>
    </TooltipProvider>
  )
}
