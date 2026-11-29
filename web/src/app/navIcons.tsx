export type IconName =
  | 'inbox'
  | 'rupee'
  | 'star'
  | 'home'
  | 'list'
  | 'shuffle'
  | 'mail'
  | 'file'
  | 'target'
  | 'dollar'
  | 'clock'
  | 'calendar'
  | 'receipt'
  | 'userplus'
  | 'wallet'
  | 'coins'
  | 'map'
  | 'link'
  | 'chart'
  | 'plug'
  | 'settings'
  | 'users'
  | 'team'
  | 'menu'
  | 'search'
  | 'chat'
  | 'bell'
  | 'sun'
  | 'moon'
  | 'down'
  | 'logout'
  | 'x'
  | 'flag'
  | 'check'
  | 'approve'
  | 'right'
  | 'plus'
  | 'lock'
  | 'more'
  | 'work'
  | 'people'
  | 'mytime'
  | 'mypay'

const OF_ROUTE: Record<string, IconName> = {
  '/dash': 'home',
  '/mywork': 'work',
  '/orders': 'list',
  '/chat': 'chat',
  '/team': 'team',
  '/approvals': 'approve',
  '/counties': 'map',
  '/clients': 'target',
  '/billing': 'dollar',
  '/people': 'people',
  '/time': 'clock',
  '/payroll': 'rupee',
  '/hiring': 'userplus',
  '/petty': 'wallet',
  '/reports': 'chart',
  '/settings': 'settings',
  '/me/time': 'mytime',
  '/me/pay': 'mypay',
}

const SPRITE = `${import.meta.env.BASE_URL}icons.svg`

export function Icon({ name, on }: { name: IconName; on?: boolean | undefined }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <use href={`${SPRITE}#${name}${on ? '-fill' : ''}`} />
    </svg>
  )
}

export const RouteIcon = ({ to, on }: { to: string; on?: boolean }) => <Icon name={OF_ROUTE[to] ?? 'file'} on={on} />
