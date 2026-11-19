import { useEffect, useRef, type ReactNode } from 'react'
import { Chip } from './Chip'
import { Glyph } from './IntentIcon'

export type StepState = 'done' | 'now' | 'todo'
export interface Step { id: string; title: string; tag?: string; text: ReactNode; state: StepState; body?: ReactNode; keep?: boolean; action?: ReactNode; undo?: ReactNode }

const SAID: Record<StepState, string> = { done: 'Done', now: 'Now', todo: 'Not yet' }

function Fresh({ children, undo, onPress }: { children: ReactNode; undo?: boolean; onPress: () => void }) {
  const born = useRef(Infinity)
  useEffect(() => {
    born.current = performance.now()
  }, [])
  return (
    <div
      className={undo ? 'tf-steps__undo' : 'tf-steps__act'}
      onClickCapture={(e) => {
        if (e.timeStamp - born.current < 700) {
          e.preventDefault()
          e.stopPropagation()
        } else onPress()
      }}
    >
      {children}
    </div>
  )
}

function Item({ s, n }: { s: Step; n: number }) {
  const li = useRef<HTMLLIElement>(null)
  const was = useRef(s.state)
  const pressed = useRef(false)
  const press = () => {
    pressed.current = true
  }
  useEffect(() => {
    if (was.current === s.state) return
    was.current = s.state
    if (pressed.current && document.activeElement === document.body) li.current?.focus({ preventScroll: true })
    pressed.current = false
  }, [s.state])
  return (
    <li ref={li} tabIndex={-1} data-state={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
      <span className="tf-steps__mark">
        {s.state === 'done' ? (
          <Glyph>
            <path d="m3.5 8.5 3 3 6-7" />
          </Glyph>
        ) : (
          <span aria-hidden="true">{n}</span>
        )}
        <span className="tf-sr-only">{SAID[s.state]}</span>
      </span>
      <div className="tf-steps__main">
        <div className="tf-steps__head">
          <div>
            <h2 className="tf-heading">
              {s.title}
              {s.tag ? <Chip plain>{s.tag}</Chip> : null}
            </h2>
            <p>{s.text}</p>
          </div>
          {s.state === 'now' && s.action ? <Fresh onPress={press}>{s.action}</Fresh> : null}
          {s.state === 'done' && s.undo ? <Fresh undo onPress={press}>{s.undo}</Fresh> : null}
        </div>
        {s.body && (s.state === 'now' || (s.state === 'done' && s.keep)) ? <div className="tf-steps__body">{s.body}</div> : null}
      </div>
    </li>
  )
}

export function Steps({ label, steps }: { label: string; steps: Step[] }) {
  return (
    <ol className="tf-steps" aria-label={label}>
      {steps.map((s, i) => (
        <Item key={s.id} s={s} n={i + 1} />
      ))}
    </ol>
  )
}
