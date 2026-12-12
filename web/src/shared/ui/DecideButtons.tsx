import { useEffect, useRef, useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { useUi } from '@/shared/ui/UiProvider'
import { useVariant } from '@/shared/lib/appearance'

type Outcome = 'approved' | 'refused'

function Why({ title, ask, focus, onCancel, onSend }: { title: string; ask: string; focus?: boolean | undefined; onCancel: () => void; onSend: (note: string) => Promise<string | null> }) {
  const box = useRef<HTMLDivElement>(null)
  const born = useRef(Infinity)
  useEffect(() => {
    born.current = performance.now()
    if (focus) box.current?.querySelector('textarea')?.focus()
  }, [focus])
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div ref={box}>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Fields>
        <Field label={ask} wide>
          <Textarea label={ask} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby={undefined} title={title} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" data-step="" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn
          busy={busy}
          onClick={(e) => {
            if (e.timeStamp - born.current < 250) return
            setBusy(true)
            void onSend(note.trim()).then((e) => {
              setBusy(false)
              setFault(e)
            })
          }}
        >
          Send
        </Btn>
      </FormActions>
    </div>
  )
}

export function DecideButtons({
  can,
  why,
  busy,
  noun,
  rec,
  inline,
  about,
  ask: label = 'Reason (optional, the person sees it)',
  onSettled,
  onDecide,
}: {
  can: boolean
  why: string
  busy: boolean
  noun: string
  rec: string
  inline?: boolean
  about?: string
  ask?: string
  onSettled: (fault: string | null) => void
  onDecide: (decision: Outcome, note?: string) => Promise<string | null>
}) {
  const { openModal, closeModal, toast } = useUi()
  const reference = useVariant() === 'reference'
  const [asking, setAsking] = useState(false)
  const [back, setBack] = useState(0)
  const pair = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (back) pair.current?.querySelector<HTMLButtonElement>('[data-decline]')?.focus()
  }, [back])
  if (!can) return <span className="tf-muted text-13">{why}</span>
  const run = async (decision: Outcome, note?: string) => {
    const e = await onDecide(decision, note || undefined)
    if (decision === 'approved' || !e) onSettled(e)
    if (e) return e
    toast({ title: `${noun[0]?.toUpperCase()}${noun.slice(1)} ${decision === 'approved' ? 'approved' : 'declined'}`, rec })
    return null
  }
  const ask = (close: () => void, focus?: boolean) => (
    <Why
      focus={focus}
      title="Reason"
      ask={label}
      onCancel={close}
      onSend={async (note) => {
        const e = await run('refused', note)
        if (!e) close()
        return e
      }}
    />
  )
  const done = () => {
    setAsking(false)
    setBack((n) => n + 1)
  }
  if (asking)
    return (
      <div className="grid min-w-64 text-left" onKeyDown={(e) => (e.key === 'Escape' ? done() : undefined)}>
        {ask(done, true)}
      </div>
    )
  return (
    <span ref={pair} className="flex gap-2">
      <Btn size="sm" busy={busy} className={reference ? 'border-transparent bg-success-soft text-success-text hover:bg-success-soft hover:brightness-95' : undefined} onClick={() => void run('approved')}>
        Approve
      </Btn>
      <Btn
        size="sm"
        variant={reference ? 'secondary' : 'outline'}
        className={reference ? 'border-transparent bg-danger-soft text-danger-text hover:bg-danger-soft hover:brightness-95' : undefined}
        busy={busy}
        data-decline=""
        data-step=""
        onClick={() => (inline ? setAsking(true) : openModal(reference ? { title: about ? 'Decline request' : `Decline this ${noun}?`, ...(about ? { description: about } : {}), body: <div className="tf-decline">{ask(closeModal)}</div> } : { title: `Decline this ${noun}?`, body: ask(closeModal) }))}
      >
        Decline
      </Btn>
    </span>
  )
}

export function whyNot(mine: boolean): string {
  return mine ? 'Yours, so someone else decides' : 'Another department’s lead or an admin decides'
}
