import { useCallback } from 'react'
import { PAIRS } from '@/data/org'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { orderAsEdited, orderById } from '@/domain/orders/orders'
import { setAssignee } from '@/domain/orders/orderWrites'
import { useStaff, whoName } from '@/domain/people/roster'
import { useGo } from '@/shared/hooks/useGo'
import type { TreeReassign } from '@/shared/ui/AssignTree'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { useUi } from '@/shared/ui/UiProvider'
import { givenChange } from './givenReassign'

export function useGivenReassign(server: boolean): TreeReassign {
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const navigate = useGo()
  const everyone = useStaff()
  const stageName = useStageName()
  const may = can('assign')

  return useCallback(
    (row) => {
      const found = orderById(server ? row.number : (row.orderId ?? row.number))
      const change = givenChange(row, may, server, found && !server ? orderAsEdited(found) : found)
      if (!change) return undefined
      if (change.kind === 'server') return () => void navigate({ to: '/orders/$orderId', params: { orderId: change.number }, search: { tab: 'Assignment' } })
      const { orderId, stage } = change
      return () => {
        const base = orderById(orderId)
        if (!base) return
        const o = orderAsEdited(base)
        const held = o.a[stage]
        const pick = (value: string) => {
          closeModal()
          const to = value === '__clear' ? null : value
          const refused = setAssignee(me, orderId, stage, to)
          if (refused) toast({ title: 'Not changed', rec: orderId, text: `${refused} Open the order to confirm it there.` })
          else toast({ title: to ? `${stageName(stage)} given to ${whoName(to)}` : `${stageName(stage)} unassigned`, rec: orderId })
        }
        openModal({
          title: `Who does ${stageName(stage)} on ${orderId}`,
          size: 'sm',
          body: (
            <PersonPicker
              label={`Assign ${stageName(stage)}`}
              stage={stage}
              people={everyone}
              value={held ?? ''}
              placeholder="Choose someone"
              {...(held ? { clear: 'Unassign' } : {})}
              note={(x) => (wouldSelfReview(o.a, stage, x.id) ? `Did the ${stageName(PAIRS[stage] ?? '')}` : undefined)}
              onChange={(v) => v !== (held ?? '') && pick(v || '__clear')}
              onOverTarget={(x) => x.id !== held && pick(x.id)}
            />
          ),
        })
      }
    },
    [may, server, me, navigate, openModal, closeModal, toast, everyone, stageName],
  )
}
