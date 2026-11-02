import { useSession } from '@/domain/auth/SessionProvider'
import { visibleNav } from '@/domain/auth/permissions'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { Press } from '@/shared/ui/Button'

const ROUTES = ['mywork', 'orders', 'leave', 'mypay']

const item =
  'flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-center text-eyebrow font-semibold text-foreground'

export function BottomNav({ current, onMore }: { current: string; onMore: (el: HTMLButtonElement) => void }) {
  const { me } = useSession()
  const navigate = useGo()
  const items = visibleNav(me).flatMap((g) => g.t)
  const shown = ROUTES.flatMap((r) => items.filter((t) => t[1] === r))
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-50 flex border-t border-hair bg-card pb-[env(safe-area-inset-bottom)] print:hidden"
    >
      {shown.map(([label, route, glyph]) => (
        <Anchor
          key={route}
          href={`/${route}`}
          className={`${item} aria-[current=page]:text-brand`}
          aria-current={route === current ? 'page' : undefined}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            navigate({ to: `/${route}` })
          }}
        >
          <span aria-hidden className="text-lead">
            {glyph}
          </span>
          {label}
        </Anchor>
      ))}
      <Press className={item} label="More" aria-haspopup="dialog" onClick={(e) => onMore(e.currentTarget)}>
        <span aria-hidden className="text-lead">
          ⋯
        </span>
        More
      </Press>
    </nav>
  )
}
