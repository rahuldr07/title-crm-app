import type { CSSProperties } from 'react'
import { Glyph } from './IntentIcon'
import { initials } from '@/shared/lib/format'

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

const STATE_WORD: Record<TrackState, string> = { done: 'Done', now: 'In progress', blocked: 'Blocked', todo: 'Not started' }

const LOCK = 'M5 7V5.2a3 3 0 0 1 6 0V7M4 7h8v6.5H4z'

function CircleStep({ s }: { s: TrackStep }) {
  const waiting = s.state === 'blocked' && s.tone === 'waiting'
  const circle = s.who ? 'tf-avatar tf-avatar--brand order-2' : 'tf-avatar tf-avatar--empty order-2'
  return (
    <li className="flex min-w-0 flex-col items-center gap-1.5 text-center" data-tone={waiting ? 'waiting' : undefined} aria-current={s.state === 'now' || s.state === 'blocked' ? 'step' : undefined}>
      <b className="order-1 text-13 font-semibold text-ink2">
        {s.label}
        <span className="tf-sr-only">{waiting ? ', waiting' : SAID[s.state]}</span>
      </b>
      <span className={`order-3 inline-flex max-w-full items-center gap-1 text-13 wrap-anywhere${s.who ? ' font-medium' : ' text-ink2'} [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:shrink-0`}>
        {s.onPick ? null : (
          <Glyph>
            <path d={LOCK} />
          </Glyph>
        )}
        {s.who ?? 'Nobody yet'}
      </span>
      {s.onPick ? (
        <button type="button" className={`${circle} hover:ring-2 hover:ring-primary${s.who ? '' : ' border border-dashed border-control'}`} aria-label={s.who ? `${s.who}, ${s.label}. Choose who does it` : `Assign ${s.label}, nobody yet`} title={s.who ? `${s.who} · choose who does ${s.label}` : `Assign ${s.label}`} onClick={s.onPick}>
          {s.who ? initials(s.who) : '+'}
        </button>
      ) : (
        <span className={`${circle} opacity-80`} aria-hidden title={s.who ? `${s.who} · fixed here` : 'Nobody yet · fixed here'}>
          {s.who ? initials(s.who) : '·'}
        </span>
      )}
      {s.onPick ? null : <span className="tf-sr-only">, fixed here</span>}
      <span className="order-4 text-xs text-ink2">
        {s.meta && s.meta !== 'Nobody yet' ? s.meta : STATE_WORD[s.state]}
        {s.by ? <span className={s.late ? 'block font-semibold text-danger-text' : 'block'}>{s.late ? 'Was due' : 'By'} {s.by}</span> : null}
      </span>
    </li>
  )
}

const MARK = { blocked: 'M8 3v6M8 12.2v.1', waiting: 'M6 4.5v7M10 4.5v7' } as const

export function Track({ steps, label, end, circles = false }: { steps: TrackStep[]; label: string; end?: string; circles?: boolean }) {
  if (circles)
    return (
      <ol aria-label={label} className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-x-3 gap-y-5 p-0">
        {steps.map((s) => (
          <CircleStep key={s.label} s={s} />
        ))}
      </ol>
    )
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
