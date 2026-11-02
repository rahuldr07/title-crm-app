import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Btn } from './Button'
import { Glyph } from './IntentIcon'
import { Empty } from './Banner'
import { AppError } from '@/shared/lib/errors'
import { log } from '@/shared/lib/log'

export function LoadFailed({
  what,
  error,
  onRetry,
}: {
  what: string
  error?: unknown
  onRetry?: (() => void) | undefined
}) {
  const detail = error instanceof AppError ? error.message : import.meta.env.DEV && error instanceof Error ? error.message : null
  return (
    <Empty
        icon={
          <Glyph>
            <path d="M8 2 14.5 13.5h-13Z" />
            <path d="M8 6.5v3M8 11.6v.1" />
          </Glyph>
        }
        action={
          onRetry ? (
            <Btn size="sm" onClick={onRetry}>
              Try again
            </Btn>
          ) : undefined
        }
      >
        {what} could not be loaded{detail ? ` — ${detail}` : '.'}
      </Empty>
  )
}

interface BoundaryProps {
  children: ReactNode
  what?: string
}

interface BoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    log.error('Screen error', [error.stack ?? error.message, info.componentStack].join('\n'))
  }

  render() {
    if (this.state.error) {
      return (
        <LoadFailed
          what={this.props.what ?? 'This screen'}
          error={this.state.error}
          onRetry={() => this.setState({ error: null })}
        />
      )
    }
    return this.props.children
  }
}
