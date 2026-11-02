import { useEffect } from 'react'
import { Btn } from '@/shared/ui/Button'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { AppError } from '@/shared/lib/errors'
import { log } from '@/shared/lib/log'
import { Icon } from './navIcons'

export function RouteError({ error, reset }: { error: unknown; reset?: () => void }) {
  useTitlePart('page', 'This screen did not load')
  useEffect(() => {
    log.error('Route error', error)
  }, [error])
  const detail = error instanceof AppError ? error.message : import.meta.env.DEV && error instanceof Error ? error.message : null
  return (
    <div className="tf-refusal" role="alert">
      <Icon name="file" />
      <div className="tf-refusal__title">This screen could not be loaded</div>
      <div>{detail ?? 'Something went wrong while loading it. Your work is safe.'}</div>
      {reset ? (
        <div className="tf-refusal__actions">
          <Btn size="sm" onClick={reset}>
            Try again
          </Btn>
        </div>
      ) : null}
    </div>
  )
}
