import { useSession } from '@/domain/auth/SessionProvider'
import { useChatBadge } from '@/domain/chat/chatBadge'
import { barFor, menuFor, whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from '@/shared/ui/Anchor'
import { Press } from '@/shared/ui/Button'
import { Icon, RouteIcon } from './navIcons'
import { badgeSays, navBadge } from './badges'
import { useNavCounts } from './useNavCounts'

export function BottomNav({ current, onMore }: { current: string; onMore: (el: HTMLButtonElement) => void }) {
  const { me } = useSession()
  const counts = useNavCounts()
  const chat = useChatBadge()
  const navigate = useGo()
  const who = whoOf(me)
  const bar = barFor(who)
  const items = menuFor(who).flatMap((g) => g.t)
  const shown = bar.flatMap((to) => (to === '/chat' ? [{ label: 'Chat', to }] : items.filter((t) => t.to === to)))
  return (
    <nav aria-label="Quick navigation" className="tf-bottomnav">
      {shown.map(({ label, to }) => {
        const n = to === '/chat' ? chat.direct + chat.mentions : navBadge(to, counts)
        return (
        <Anchor
          key={to}
          href={to}
          aria-current={to === current ? 'page' : undefined}
          go={() => navigate({ to })}
        >
          <span>
            <RouteIcon to={to} on={to === current} />
            {n ? (
              <span className="tf-dot -top-0.5 right-1" aria-hidden="true">
                {n > 9 ? '9+' : n}
              </span>
            ) : null}
          </span>
          {label}
          {n ? <span className="tf-sr-only">, {badgeSays(to, n)}</span> : null}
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
