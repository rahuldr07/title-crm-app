import type { CSSProperties } from 'react'
import { Glyph } from './IntentIcon'

export type TrackState = 'done' | 'now' | 'blocked' | 'todo'

const SAID: Record<TrackState, string> = { done: ', done', now: ', in progress', blocked: ', blocked', todo: ', not started' }

export function Track({ steps, label }: { steps: { label: string; state: TrackState; meta?: string }[]; label: string }) {
  return (
    <ol aria-label={label} tabIndex={0} className="tf-track m-0 list-none p-0" style={{ '--n': steps.length } as CSSProperties}>
      {steps.map((s) => (
        <li key={s.label} className={`tf-track__step${s.state === 'todo' ? '' : ` is-${s.state}`}`} aria-current={s.state === 'now' || s.state === 'blocked' ? 'step' : undefined}>
          <span className="tf-track__dot" aria-hidden>
            {s.state === 'done' ? (
              <Glyph>
                <path d="m3.5 8.5 3 3 6-7" />
              </Glyph>
            ) : s.state === 'blocked' ? (
              <Glyph>
                <path d="M8 3v6M8 12.2v.1" />
              </Glyph>
            ) : null}
          </span>
          <b>
            {s.label}
            <span className="tf-sr-only">{SAID[s.state]}</span>
          </b>
          {s.meta ? <span>{s.meta}</span> : null}
        </li>
      ))}
    </ol>
  )
}
