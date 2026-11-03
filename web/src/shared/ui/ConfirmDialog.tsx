import { useId, useState } from 'react'
import { canConfirm } from '@/shared/lib/confirmGate'
import { log } from '@/shared/lib/log'
import { Refusal } from '@/shared/lib/refusal'
import { Banner } from './Banner'
import { Btn, IconButton } from './Button'
import type { ConfirmSpec } from './Confirm'
import { Dialog, DialogContent, DialogTitle } from './primitives/dialog'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Glyph, IntentIcon } from './IntentIcon'

export default function ConfirmDialog({ spec, opener, onClose }: { spec: ConfirmSpec; opener: HTMLElement | null; onClose: () => void }) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const gated = Boolean(spec.reason || spec.typeToConfirm)
  const ready = canConfirm(spec, typed)

  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    setFault(null)
    try {
      await spec.onConfirm(spec.reason ? typed.trim() : undefined)
      onClose()
    } catch (e) {
      if (e instanceof Refusal) setFault(e.message)
      else {
        log.error('A confirmed action failed', e)
        setFault('That did not go through.')
      }
    } finally {
      setBusy(false)
    }
  }

  const waiting = spec.reason ? 'Write why first' : `Type ${spec.typeToConfirm} first`

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        size={spec.reason ? 'md' : 'sm'}
        aria-describedby={`${id}-d`}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          const box = e.currentTarget as HTMLElement | null
          const first = box?.querySelector<HTMLElement>('textarea, input') ?? box?.querySelector<HTMLElement>('[data-safe]')
          first?.focus()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          const back = opener?.isConnected ? opener : document.querySelector<HTMLElement>('main')
          back?.focus()
        }}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onInteractOutside={(e) => {
          if (typed || busy) e.preventDefault()
        }}
      >
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <IconButton className="tf-dialog__close" size="icon" label="Close" onClick={() => !busy && onClose()}>
            <Glyph>
              <path d="m4 4 8 8M12 4l-8 8" />
            </Glyph>
          </IconButton>
          <div className="tf-dialog__head">
            <IntentIcon intent={spec.intent} />
            <DialogTitle>{spec.title}</DialogTitle>
            <div className="tf-dialog__description" id={`${id}-d`}>
              {spec.body}
            </div>
          </div>
          {fault ? (
            <div role="alert">
              <Banner tone="danger">
                {fault}
              </Banner>
            </div>
          ) : null}
          {spec.facts?.length ? (
            <dl className="tf-dialog__fact">
              {spec.facts.map(([k, v]) => (
                <div className="contents" key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {spec.reason ? (
            <label className="tf-field">
              <span className="tf-label">
                {spec.reason.label} <span className="tf-label__req">*</span>
              </span>
              <textarea className="tf-textarea" placeholder={spec.reason.placeholder} value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
          ) : null}
          {spec.typeToConfirm ? (
            <label className="tf-field">
              <span className="tf-label">
                Type <b className="font-mono">{spec.typeToConfirm}</b> to confirm
              </span>
              <input className="tf-input font-mono" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
          ) : null}
          <div className="tf-dialog__footer">
            <Btn variant="outline" data-safe onClick={() => !busy && onClose()}>
              {spec.cancel}
            </Btn>
            <Btn submit variant={spec.intent === 'loss' ? 'destructive' : 'primary'} busy={busy} {...blockedBy(spec.blocked, gated && !ready && waiting)}>
              {spec.confirm}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
