import { Icon } from '@/shared/ui/Icon'
import type { CSSProperties } from 'react'
import { toast } from 'sonner'
import { durationOf, normalise, overflow, type ToastSpec } from '@/shared/lib/toastSpec'

const MARK = {
  ok: <path d="m7.5 12.5 3 3 6-6.5" />,
  info: (
    <>
      <path d="M12 11v5.5" />
      <path d="M12 7.6v.1" />
    </>
  ),
  warn: (
    <>
      <path d="M12 8.5v5" />
      <path d="M12 16.9v.1" />
    </>
  ),
  err: <path d="m8.8 8.8 6.4 6.4m0-6.4-6.4 6.4" />,
} as const

function ToneIcon({ kind }: { kind: keyof typeof MARK }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {kind === 'warn' ? <path className="tf-toast__shape" d="M10.1 3.6 1.9 17.8A2.2 2.2 0 0 0 3.8 21h16.4a2.2 2.2 0 0 0 1.9-3.2L13.9 3.6a2.2 2.2 0 0 0-3.8 0Z" /> : <circle className="tf-toast__shape" cx="12" cy="12" r="10.5" />}
      <g className="tf-toast__mark">{MARK[kind]}</g>
    </svg>
  )
}

export function InkToast({ id, spec }: { id: string | number; spec: ToastSpec }) {
  const { tone, title, rec, text, action, link, progress } = normalise(spec)
  const mini = tone === 'mini'
  const kind = mini ? 'ok' : tone === 'loading' ? 'info' : tone
  const icon = tone === 'loading' ? <span className="tf-spinner" /> : <ToneIcon kind={kind} />
  const close = (
    <button type="button" className="tf-toast__close" aria-label="Dismiss" onClick={() => toast.dismiss(id)}>
      <Icon name="x" />
    </button>
  )
  if (mini) {
    return (
      <div key={tone} className="tf-toast tf-toast--mini">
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
      className="tf-toast"
      data-tone={kind}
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
              className="tf-toast__action"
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
