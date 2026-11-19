import { useSession } from '@/domain/auth/SessionProvider'
import { barFor, menuFor, whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { Press } from '@/shared/ui/Button'
import { Icon, RouteIcon } from './navIcons'
import { navBadge } from './badges'
import { useNavCounts } from './useNavCounts'

export function BottomNav({ current, onMore }: { current: string; onMore: (el: HTMLButtonElement) => void }) {
  const { me, can } = useSession()
  const counts = useNavCounts()
  const navigate = useGo()
  const who = whoOf(me)
  const bar = barFor(who)
  const items = menuFor(who).flatMap((g) => g.t)
  const shown = bar.flatMap((to) => items.filter((t) => t.to === to))
  return (
    <nav aria-label="Quick navigation" className="tf-bottomnav">
      {shown.map(({ label, to }) => {
        const n = navBadge(to, counts, can('all'))?.n
        return (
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
          <span>
            <RouteIcon to={to} />
            {n ? (
              <span className="tf-dot -top-0.5 right-1" aria-label={`${n} waiting`}>
                {n > 9 ? '9+' : n}
              </span>
            ) : null}
          </span>
          {label}
        </Anchor>
        )
      })}
      <Press label="More" aria-haspopup="dialog" aria-current={items.some((t) => t.to === current) && !bar.includes(current) ? 'page' : undefined} onClick={(e) => onMore(e.currentTarget)}>
        <span>
          <Icon name="more" />
        </span>
        More
      </Press>
    </nav>
  )
}
