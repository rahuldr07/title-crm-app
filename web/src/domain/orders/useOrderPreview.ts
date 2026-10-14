import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { previewOrder } from './orderPreview.api'
import type { NewOrderBody } from './orders.api'

const WAIT = 350

export function useOrderPreview(body: NewOrderBody | null, on: boolean) {
  const { account, authState } = useSession()
  const text = body ? JSON.stringify(body) : null
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const t = setTimeout(() => setSettled(text), WAIT)
    return () => clearTimeout(t)
  }, [text])
  const ready = on && account !== null && authState === 'authenticated' && settled !== null && settled === text
  return useQuery({
    queryKey: ['orders', 'preview', account?.account_id, account?.tenant_id, settled],
    queryFn: () => previewOrder(JSON.parse(settled as string) as NewOrderBody),
    enabled: ready,
    retry: false,
    staleTime: 10_000,
    placeholderData: (kept) => kept,
  })
}
