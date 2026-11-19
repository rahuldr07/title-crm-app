import type { ReactNode } from 'react'

export function Paper({ mark, children }: { mark?: string; children: ReactNode }) {
  return (
    <div className="tf-paper">
      {mark ? (
        <>
          <span className="tf-paper__mark" aria-hidden="true" data-t={mark} />
          <p className="tf-sr-only">This is a {mark.toLowerCase()}.</p>
        </>
      ) : null}
      {children}
    </div>
  )
}

export function PaperHead({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="tf-paper__head">
      <div>{children}</div>
      {aside ? <div className="tf-paper__aside">{aside}</div> : null}
    </div>
  )
}
