import type { ReactNode } from 'react'
import { PageHead } from '@/shared/ui/PageHead'
import type { RowAction } from '@/shared/ui/RowActions'
import { Tabs } from '@/shared/ui/Tabs'

export const SAVED = 'saved:'

export const NEEDS: readonly string[] = ['late', 'nobody', 'due-soon', 'waiting']

export function OrdersHead({ views, active, onPick, sub, inbox, actions, more }: {
  views: readonly { key: string; label: string; count?: number }[]
  active: string
  onPick: (key: string) => void
  sub?: ReactNode
  inbox: number | null
  actions?: ReactNode
  more?: RowAction[]
}) {
  const where = views.filter((v) => !NEEDS.includes(v.key))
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
          tabs={shown.map((v) => [v.label, v.count ?? null])}
          value={shown.find((v) => v.key === active)?.label ?? ''}
          onChange={(label) => onPick(shown.find((v) => v.label === label)?.key ?? active)}
        />
      }
    />
  )
}
