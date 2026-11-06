import { Refusal } from '@/shared/lib/refusal'
import { removeRole, useRoles } from '@/domain/auth/roles'
import { useStaff } from '@/domain/people/roster'
import { useSession } from '@/domain/auth/SessionProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function useRoleRemoval() {
  const roles = useRoles()
  const staff = useStaff()
  const { me } = useSession()
  const ask = useConfirm()
  return (id: string, onDone: (spec: ToastSpec) => void) => {
    const r = roles.find((x) => x.id === id)
    if (!r || r.lock) return
    const held = staff.filter((s) => s.r === id)
    ask({
      intent: 'loss',
      title: `Remove ${r.n}?`,
      body: held.length
        ? `${held.length} ${held.length === 1 ? 'person' : 'people'} (${held.map((s) => s.n).join(', ')}) will drop back to Staff.`
        : 'Nobody holds this role.',
      confirm: `Remove ${r.n}`,
      cancel: 'Keep the role',
      onConfirm: () => {
        const refused = removeRole(me, id)
        if (refused) throw new Refusal(refused)
        onDone({ title: 'Role removed', rec: r.n })
      },
    })
  }
}
