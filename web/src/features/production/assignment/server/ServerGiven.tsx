import { useSearch } from '@tanstack/react-router'
import { useGiven, useMayGiveOut, useServerCapacity, useWaiting } from '@/domain/assignment/useAssignmentServer'
import { useServerNobody } from '@/domain/assignment/useServerNobody'
import { wallNow } from '@/shared/lib/clock'
import { istDay } from '@/shared/lib/ist'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { GivenView } from '@/features/production/assignment/GivenView'

export function ServerGiven() {
  const search: { day?: string } = useSearch({ from: '/team' })
  const capacity = useServerCapacity()
  const day = search.day ?? capacity.data?.day ?? (capacity.isError ? istDay(wallNow()) : undefined)
  const given = useGiven(day)
  const nobody = useServerNobody().data?.orders ?? 0
  const waiting = useWaiting().data?.total ?? 0
  const mayGive = useMayGiveOut()
  if (!day) return <SkeletonLines lines={6} />
  const data = given.data ?? { day, rows: [], people: [] }
  return (
    <GivenView
      data={data}
      day={day}
      today={istDay(wallNow())}
      loading={given.isPending || given.isPlaceholderData}
      error={given.isError ? given.error.message : null}
      min={capacity.data?.day}
      nobody={nobody && day === capacity.data?.day ? nobody : 0}
      mayGive={mayGive}
      waiting={waiting}
      server
    />
  )
}
