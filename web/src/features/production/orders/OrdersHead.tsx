import type { ReactNode } from 'react'
import { PageHead } from '@/shared/ui/PageHead'
import { QuickViews } from '@/shared/ui/QuickViews'
import type { RowAction } from '@/shared/ui/RowActions'

export const SAVED = 'saved:'

export function OrdersHead({ views, active, onPick, sub, inbox, actions, more }: {
  views: readonly { key: string; label: string; count?: number; urgent?: true; tone?: 'waiting' }[]
  active: string
  onPick: (key: string) => void
  sub: ReactNode
  inbox: number | null
  actions?: ReactNode
  more?: RowAction[]
}) {
  const shown = inbox === null ? [...views] : [...views.slice(0, 1), { key: 'inbox', label: 'Inbox', count: inbox }, ...views.slice(1)]
  return (
    <PageHead
      band
      title="Orders"
      sub={sub}
      actions={actions}
      more={more}
      tabs={<QuickViews views={shown} out={shown.filter((v) => !v.key.startsWith(SAVED)).length} moreLabel="Saved views" active={active} onPick={onPick} />}
    />
  )
}
