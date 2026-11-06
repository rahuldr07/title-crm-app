import type { CSSProperties } from 'react'
import { toast } from 'sonner'
import { durationOf, normalise, overflow, type ToastSpec } from '@/shared/lib/toastSpec'
import { Glyph } from './IntentIcon'

const ICON = {
  ok: <path d="m3.5 8.5 3 3 6-7" />,
  info: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.2v4M8 4.8v.1" />
    </>
  ),
  warn: <path d="M8 2 14.5 13.5h-13ZM8 6.5v3M8 11.6v.1" />,
  err: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v3.5M8 11v.1" />
    </>
  ),
}

export function InkToast({ id, spec }: { id: string | number; spec: ToastSpec }) {
  const { tone, title, rec, text, action, link, progress } = normalise(spec)
  const mini = tone === 'mini'
  const kind = mini ? 'ok' : tone === 'loading' ? 'info' : tone
  const icon = tone === 'loading' ? <span className="tf-spinner" /> : <Glyph>{ICON[kind]}</Glyph>
  const close = (
    <button type="button" className="tf-toast__close" aria-label="Dismiss" onClick={() => toast.dismiss(id)}>
      <Glyph>
        <path d="m4 4 8 8m0-8-8 8" />
      </Glyph>
    </button>
  )
  if (mini) {
    return (
      <div key={tone} className="tf-toast tf-toast--mini tf-toast--ok">
        <span className="tf-toast__icon" aria-hidden>
          {icon}
        </span>
        <span className="tf-toast__title">{title}</span>
        {rec ? <span className="tf-toast__rec">{rec}</span> : null}
      </div>
    )
  }
  return (
    <div
      key={tone}
      className={`tf-toast tf-toast--${kind}`}
      role={tone === 'err' ? 'alert' : undefined}
      style={action?.undo ? ({ '--dur': `${durationOf(spec)}ms` } as CSSProperties) : undefined}
    >
      <span className="tf-toast__icon" aria-hidden>
        {icon}
      </span>
      <div className="tf-toast__body">
        <div className="tf-toast__title">{title}</div>
        <div className="tf-toast__meta">
          {rec ? (
            <>
              <span className="tf-toast__rec">{rec}</span>
              <i />
            </>
          ) : null}
          <span>just now</span>
        </div>
        {text ? <div className="tf-toast__text">{text}</div> : null}
      </div>
      {action || link ? (
        <div className="tf-toast__side">
          {action ? (
            <button
              type="button"
              className={`tf-toast__action${action.quiet ? ' tf-toast__action--quiet' : ''}`}
              onClick={() => {
                toast.dismiss(id)
                action.on()
              }}
            >
              {action.undo ? (
                <svg className="tf-toast__ring" viewBox="0 0 18 18" aria-hidden>
                  <circle cx="9" cy="9" r="7" />
                  <circle cx="9" cy="9" r="7" />
                </svg>
              ) : null}
              {action.label}
            </button>
          ) : null}
          {link ? (
            <button type="button" className="tf-toast__link" onClick={link.on}>
              {link.label}
            </button>
          ) : null}
        </div>
      ) : (
        <span />
      )}
      {progress != null ? (
        <div className="tf-toast__prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <i style={{ '--p': progress } as CSSProperties} />
        </div>
      ) : null}
      {close}
    </div>
  )
}

const MAX = 6
const errs = new Set<string | number>()

export function showInk(id: number, spec: ToastSpec, forget: () => void): void {
  if (spec.tone === 'err') errs.add(id)
  else errs.delete(id)
  toast.custom(() => <InkToast id={id} spec={spec} />, {
    id,
    duration: durationOf(spec),
    onDismiss: forget,
    onAutoClose: forget,
  })
  const active = toast.getToasts().filter((x) => !('dismiss' in x && x.dismiss))
  for (const gone of overflow(active.map((t) => ({ id: t.id, err: errs.has(t.id) })), MAX)) toast.dismiss(gone)
}

export const clearInk = (): void => void toast.dismiss()
