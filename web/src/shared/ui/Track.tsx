import type { CSSProperties } from 'react'
import { Glyph } from './IntentIcon'

export type TrackState = 'done' | 'now' | 'blocked' | 'todo'

export interface TrackStep {
  label: string
  state: TrackState
  meta?: string | undefined
  by?: string | undefined
  who?: string | undefined
  onPick?: (() => void) | undefined
  tone?: 'waiting' | undefined
  late?: boolean | undefined
}

const SAID: Record<TrackState, string> = { done: ', done', now: ', in progress', blocked: ', blocked', todo: ', not started' }

const MARK = { blocked: 'M8 3v6M8 12.2v.1', waiting: 'M6 4.5v7M10 4.5v7' } as const

export function Track({ steps, label, end }: { steps: TrackStep[]; label: string; end?: string }) {
  const sent = steps.every((s) => s.state === 'done')
  return (
    <ol aria-label={label} tabIndex={0} className="tf-track m-0 list-none p-0" style={{ '--n': steps.length + (end ? 1 : 0) } as CSSProperties}>
      {steps.map((s) => {
        const waiting = s.state === 'blocked' && s.tone === 'waiting'
        return (
          <li key={s.label} className={`tf-track__step${s.state === 'todo' ? '' : ` is-${s.state}`}`} data-tone={waiting ? 'waiting' : undefined} aria-current={s.state === 'now' || s.state === 'blocked' ? 'step' : undefined}>
            <span className="tf-track__dot" aria-hidden />
            <b>
              {s.state === 'blocked' ? (
                <Glyph>
                  <path d={MARK[waiting ? 'waiting' : 'blocked']} />
                </Glyph>
              ) : null}
              {s.label}
              <span className="tf-sr-only">{waiting ? ', waiting' : SAID[s.state]}</span>
            </b>
            {s.onPick ? (
              <button type="button" className="tf-track__pick" aria-label={s.who ? `${s.who}, ${s.label}. Choose who does it` : `Assign ${s.label}, nobody yet`} onClick={s.onPick}>
                {s.who ?? 'Assign'}
                <Glyph>
                  <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
                </Glyph>
              </button>
            ) : s.who ? (
              <span className="tf-track__who">{s.who}</span>
            ) : null}
            {s.by ? <span className={`tf-track__by${s.late ? ' font-semibold text-danger-text' : ''}`}>{s.late ? 'Was due' : 'By'} {s.by}</span> : null}
            {s.meta ? <span className="tf-track__meta">{s.meta}</span> : null}
          </li>
        )
      })}
      {end ? (
        <li className={`tf-track__step tf-track__end${sent ? ' is-done' : ''}`}>
          <span className="tf-track__dot" aria-hidden />
          <b>
            {end}
            <span className="tf-sr-only">{sent ? SAID.done : SAID.todo}</span>
          </b>
        </li>
      ) : null}
    </ol>
  )
}
