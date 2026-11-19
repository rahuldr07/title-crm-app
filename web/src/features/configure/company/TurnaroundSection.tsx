import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SlaTab } from './tabs/SlaTab'

export default function TurnaroundSection() {
  const { sub } = useSearch({ strict: false })
  const go = useGo()
  return (
    <RequireCap cap="people">
      <SlaTab sub={sub} onSub={(s) => go({ to: '/settings/$section', params: { section: 'turnaround' }, search: { sub: s } })} />
    </RequireCap>
  )
}
