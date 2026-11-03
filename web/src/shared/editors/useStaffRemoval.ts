import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { removeStaff, useStaff, findPerson } from '@/domain/people/roster'
import { useSession } from '@/domain/auth/SessionProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function useStaffRemoval() {
  const staff = useStaff()
  const { me } = useSession()
  const stageName = useStageName()
  const ask = useConfirm()
  return (id: string, onDone: (spec: ToastSpec) => void) => {
    const s = findPerson(staff, id)
    if (!s) return
    ask({
      intent: 'loss',
      title: `Remove ${s.n}?`,
      body: 'Disabling them keeps their payslips, attendance and the work they did. Removing takes the record away, and the day re-runs without them.',
      facts: [
        ['Works', s.dep.map(stageName).join(', ') || 'no department'],
        ...(s.cap ? ([['Daily target', String(s.cap)]] as [string, string][]) : []),
      ],
      confirm: `Remove ${s.n}`,
      cancel: 'Keep them',
      typeToConfirm: s.n,
      onConfirm: () => {
        const refused = removeStaff(me, id)
        if (refused) throw new Refusal(refused)
        onDone({ title: 'Staff removed', rec: s.n })
      },
    })
  }
}
