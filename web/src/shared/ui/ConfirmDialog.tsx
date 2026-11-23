import { useId, useState } from 'react'
import { canConfirm } from '@/shared/lib/confirmGate'
import { log } from '@/shared/lib/log'
import { Refusal } from '@/shared/lib/refusal'
import { Banner } from './Banner'
import { Btn } from './Button'
import type { ConfirmSpec } from './Confirm'
import { Dialog, DialogContent } from './primitives/dialog'
import { DialogTop } from './DialogParts'
import { blockedBy } from '@/shared/lib/buttonProps'

const HOLD = 700

export default function ConfirmDialog({ spec, opener, onClose }: { spec: ConfirmSpec; opener: HTMLElement | null; onClose: () => void }) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [born] = useState(() => performance.now())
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

  const waiting = spec.reason ? 'Write the reason to continue.' : `Type ${spec.typeToConfirm} first`

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        aria-describedby={`${id}-d`}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          const box = e.currentTarget as HTMLElement | null
          const go = spec.intent === 'loss' ? '[data-safe]' : '[data-go]:not([aria-disabled="true"])'
          const first = box?.querySelector<HTMLElement>('textarea, input') ?? box?.querySelector<HTMLElement>(go) ?? box
          first?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          const back = spec.focusAfter?.() ?? (opener?.isConnected ? opener : document.querySelector<HTMLElement>('main'))
          back?.focus()
        }}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onInteractOutside={(e) => {
          if (typed || busy || performance.now() - born < HOLD) e.preventDefault()
        }}
      >
        <form
          className="contents"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <DialogTop intent={spec.intent} title={spec.title} onClose={() => !busy && onClose()} busy={busy} />
          <div className="tf-dialog__body">
          <div className="tf-dialog__description" id={`${id}-d`}>
            {spec.body}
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
          </div>
          <div className="tf-dialog__footer">
            <Btn variant="outline" data-safe onClick={() => !busy && onClose()} {...blockedBy(busy && 'Wait for this to finish.')}>
              {spec.cancel}
            </Btn>
            <Btn submit data-go variant={spec.intent === 'loss' ? 'danger' : 'primary'} busy={busy} {...blockedBy(spec.blocked, gated && !ready && waiting)}>
              {spec.confirm}
            </Btn>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
