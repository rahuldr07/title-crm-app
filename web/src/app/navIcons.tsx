import { Icon, type IconName } from '@/shared/ui/Icon'

export { Icon, type IconName }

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
  '/performance': 'chart',
  '/time': 'clock',
  '/payroll': 'rupee',
  '/hiring': 'userplus',
  '/petty': 'wallet',
  '/reports': 'chart',
  '/settings': 'settings',
  '/me/time': 'mytime',
  '/me/pay': 'mypay',
}

export const RouteIcon = ({ to }: { to: string }) => <Icon name={OF_ROUTE[to] ?? 'file'} />
