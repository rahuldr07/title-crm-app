import { useGo } from '@/shared/hooks/useGo'
import type { RowAction } from '@/shared/ui/RowActions'

export function useRulesLink(section: string, shown: boolean): RowAction[] {
  const go = useGo()
  return shown ? [{ label: 'Rules', onSelect: () => go({ to: '/settings/$section', params: { section } }) }] : []
}
