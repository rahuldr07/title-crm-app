import { useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { isOpen } from '@/domain/orders/orderState'
import { setAssignee } from '@/domain/orders/orderWrites'
import { useStaff, whoName } from '@/domain/people/roster'
import { useUi } from '@/shared/ui/UiProvider'
import { SeedStagePick } from './detail/StagePick'

export function useListAssign(): (o: Order) => ((stage: string) => void) | undefined {
  const { me, can } = useSession()
  const { toast, openModal, closeModal } = useUi()
  const navigate = useNavigate()
  const everyone = useStaff()
  const stageName = useStageName()
  const may = can('assign')

  return useCallback(
    (o: Order) => {
      if (!may || !isOpen(o)) return undefined
      if (o.srv) return () => void navigate({ to: '/orders/$orderId', params: { orderId: o.id }, search: { tab: 'Assignment' } })
      return (stage: string) =>
        openModal({
          title: `Who does ${stageName(stage)} on ${o.id}`,
          size: 'sm',
          body: (
            <SeedStagePick
              stage={stage}
              assign={o.a}
              everyone={everyone}
              onPick={(value) => {
                closeModal()
                const to = value === '__clear' ? null : value
                const refused = setAssignee(me, o.id, stage, to)
                if (refused) toast({ title: 'Not changed', rec: o.id, text: `${refused} Open the order to confirm it there.` })
                else toast({ title: to ? `${stageName(stage)} given to ${whoName(to)}` : `${stageName(stage)} unassigned`, rec: o.id })
              }}
            />
          ),
        })
    },
    [may, me, navigate, openModal, closeModal, toast, everyone, stageName],
  )
}
