import { useEffect } from 'react'
import { LoadFailed } from '@/shared/ui/ErrorBoundary'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { log } from '@/shared/lib/log'
import { AppError } from '@/shared/lib/errors'

export function RouteError({ error, reset }: { error: unknown; reset?: () => void }) {
  useTitlePart('page', 'This screen did not load')
  useEffect(() => {
    log.error('Route error', error)
  }, [error])
  return <LoadFailed what="This screen" error={error instanceof AppError ? error : undefined} onRetry={reset} />
}
