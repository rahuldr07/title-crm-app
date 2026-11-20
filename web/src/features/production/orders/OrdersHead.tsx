import type { ReactNode } from 'react'
import { PageHead } from '@/shared/ui/PageHead'
import type { RowAction } from '@/shared/ui/RowActions'
import { Tabs } from '@/shared/ui/Tabs'

export const SAVED = 'saved:'

export const NEEDS: readonly string[] = ['late', 'nobody', 'due-soon', 'waiting']

export const MY_NEEDS: readonly string[] = ['my-waiting']

export function OrdersHead({ views, active, needs, onPick, sub, inbox, actions, more }: {
  views: readonly { key: string; label: string; count?: number }[]
  active: string
  needs: readonly string[]
  onPick: (key: string) => void
  sub?: ReactNode
  inbox: number | null
  actions?: ReactNode
  more?: RowAction[]
}) {
  const where = views.filter((v) => !needs.includes(v.key))
  const shown = inbox === null ? where : [...where.slice(0, 1), { key: 'inbox', label: 'Inbox', count: inbox }, ...where.slice(1)]
  return (
    <PageHead
      band
      title="Orders"
      sub={sub}
      actions={actions}
      more={more}
      tabs={
        <Tabs
          tabs={shown.map((v): [string, number | null, string] => [v.key, v.count ?? null, v.label])}
          value={needs.includes(active) ? (where[0]?.key ?? active) : active}
          onChange={onPick}
        />
      }
    />
  )
}
