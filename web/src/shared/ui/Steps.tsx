import { Icon } from '@/shared/ui/Icon'
import { useEffect, useRef, type ReactNode } from 'react'
import { Chip } from './Chip'
import { Held } from './Held'
import { useVariant } from '@/shared/lib/appearance'

export type StepState = 'done' | 'now' | 'todo'
export interface Step { id: string; title: string; tag?: string; text: ReactNode; state: StepState; body?: ReactNode; keep?: boolean; action?: ReactNode; undo?: ReactNode }

const SAID: Record<StepState, string> = { done: 'Done', now: 'Now', todo: 'Not yet' }
const SHOWN: Record<StepState, [string, 'v' | 'b' | 'n']> = { done: ['Done', 'v'], now: ['Current step', 'b'], todo: ['Pending', 'n'] }

function Item({ s, n, status }: { s: Step; n: number; status?: boolean | undefined }) {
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
          <Icon name="check" />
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
            {s.text ? <p>{s.text}</p> : null}
          </div>
          {status ? <Chip kind={SHOWN[s.state][1]}>{SHOWN[s.state][0]}</Chip> : null}
          {s.state === 'now' && s.action ? (
            <Held fresh className="" onPress={press}>
              {s.action}
            </Held>
          ) : null}
          {s.state === 'done' && s.undo ? (
            <Held fresh className="tf-steps__undo" onPress={press}>
              {s.undo}
            </Held>
          ) : null}
        </div>
        {s.body && (s.state === 'now' || (s.state === 'done' && s.keep)) ? <div className="tf-steps__body">{s.body}</div> : null}
      </div>
    </li>
  )
}

export function Steps({ label, steps, status }: { label: string; steps: Step[]; status?: boolean }) {
  const reference = useVariant() === 'reference'
  const shown = status && reference
  return (
    <ol className="tf-steps" aria-label={label}>
      {steps.map((s, i) => (
        <Item key={s.id} s={s} n={i + 1} status={shown} />
      ))}
    </ol>
  )
}
