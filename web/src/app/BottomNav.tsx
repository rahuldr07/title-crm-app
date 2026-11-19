import { useSession } from '@/domain/auth/SessionProvider'
import { barFor, menuFor, whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { Press } from '@/shared/ui/Button'
import { Icon, RouteIcon } from './navIcons'

export function BottomNav({ current, onMore }: { current: string; onMore: (el: HTMLButtonElement) => void }) {
  const { me } = useSession()
  const navigate = useGo()
  const who = whoOf(me)
  const bar = barFor(who)
  const items = menuFor(who).flatMap((g) => g.t)
  const shown = bar.flatMap((to) => items.filter((t) => t.to === to))
  return (
    <nav aria-label="Quick navigation" className="tf-bottomnav">
      {shown.map(({ label, to }) => (
        <Anchor
          key={to}
          href={to}
          aria-current={to === current ? 'page' : undefined}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            navigate({ to })
          }}
        >
          <RouteIcon to={to} />
          {label}
        </Anchor>
      ))}
      <Press label="More" aria-haspopup="dialog" aria-current={items.some((t) => t.to === current) && !bar.includes(current) ? 'page' : undefined} onClick={(e) => onMore(e.currentTarget)}>
        <Icon name="more" />
        More
      </Press>
    </nav>
  )
}
