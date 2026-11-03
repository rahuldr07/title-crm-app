import type { CSSProperties, ReactNode } from 'react'
import { LSTATE } from '@/domain/counties/links'
import type { LinkStatus } from '@/data/types'
import { Glyph } from './IntentIcon'

const SHAPE: Record<LinkStatus, { ring: string; mark: ReactNode }> = {
  ok: { ring: 'var(--success)', mark: <path d="m3.5 8.4 3 3 6-6.6" /> },
  broken: { ring: 'var(--destructive)', mark: <path d="m4.5 4.5 7 7m0-7-7 7" /> },
  moved: { ring: 'var(--warning)', mark: <path d="M3.5 8h8m-3-3 3 3-3 3" /> },
  auth: { ring: 'var(--warning)', mark: <path d="M5 7.5V6a3 3 0 0 1 6 0v1.5M4 7.5h8v5H4Z" /> },
  slow: { ring: 'var(--warning)', mark: <path d="M8 4v4l2.5 1.5" /> },
  none: { ring: 'var(--muted-foreground)', mark: <path d="M4.5 8h7" /> },
  unchecked: { ring: 'var(--muted-foreground)', mark: <path d="M4 8v.1M8 8v.1M12 8v.1" /> },
}

export function LinkPill({ status, children }: { status: LinkStatus; children?: ReactNode }) {
  const { ring, mark } = SHAPE[status]
  return (
    <span className="tf-status" style={{ '--c': ring } as CSSProperties}>
      <span className="tf-status__glyph" aria-hidden="true">
        <Glyph>{mark}</Glyph>
      </span>
      {children ?? LSTATE[status][0]}
    </span>
  )
}
