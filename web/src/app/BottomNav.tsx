import { useSession } from '@/domain/auth/SessionProvider'
import { visibleNav } from '@/domain/auth/permissions'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { Press } from '@/shared/ui/Button'
import { Icon, RouteIcon } from './navIcons'

const ROUTES = ['mywork', 'orders', 'leave', 'mypay']

export function BottomNav({ current, onMore }: { current: string; onMore: (el: HTMLButtonElement) => void }) {
  const { me } = useSession()
  const navigate = useGo()
  const items = visibleNav(me).flatMap((g) => g.t)
  const shown = ROUTES.flatMap((r) => items.filter((t) => t[1] === r))
  return (
    <nav aria-label="Quick navigation" className="tf-bottomnav">
      {shown.map(([label, route]) => (
        <Anchor
          key={route}
          href={`/${route}`}
          aria-current={route === current ? 'page' : undefined}
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            navigate({ to: `/${route}` })
          }}
        >
          <RouteIcon route={route} />
          {label}
        </Anchor>
      ))}
      <Press label="More" aria-haspopup="dialog" onClick={(e) => onMore(e.currentTarget)}>
        <Icon name="more" />
        More
      </Press>
    </nav>
  )
}
