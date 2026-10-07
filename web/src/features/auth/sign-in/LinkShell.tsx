import type { ReactNode } from 'react'
import { LockIcon } from './SignInArt'
import { Hero } from './Hero'
import { Mark } from './Mark'

export function LinkShell({ children }: { children: ReactNode }) {
  return (
    <div className="si">
      <Hero />
      <section className="si-side">
        <div className="si-card">
          <div className="si-card-mark">
            <Mark height={88} crop={220} />
          </div>
          <div className="si-stage">{children}</div>
          <p className="si-foot">
            <LockIcon size={16} />
            Encrypted connection · a link works once
          </p>
        </div>
      </section>
    </div>
  )
}
