import type { ReactNode } from 'react'
import { AuthFrame } from './AuthFrame'

export function LinkShell({ children }: { children: ReactNode }) {
  return (
    <AuthFrame foot="Encrypted connection · a link works once">
      <div className="si-stage">{children}</div>
    </AuthFrame>
  )
}
