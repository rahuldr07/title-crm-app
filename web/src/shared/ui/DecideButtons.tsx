import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { useUi } from '@/shared/ui/UiProvider'

type Outcome = 'approved' | 'refused'

function Why({ title, ask, onCancel, onSend }: { title: string; ask: string; onCancel: () => void; onSend: (note: string) => Promise<string | null> }) {
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div>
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
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn
          busy={busy}
          onClick={() => {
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
  onSettled,
  onDecide,
}: {
  can: boolean
  why: string
  busy: boolean
  noun: string
  rec: string
  inline?: boolean
  onSettled: (fault: string | null) => void
  onDecide: (decision: Outcome, note?: string) => Promise<string | null>
}) {
  const { openModal, closeModal, toast } = useUi()
  const [asking, setAsking] = useState(false)
  if (!can) return <span className="tf-muted text-13">{why}</span>
  const run = async (decision: Outcome, note?: string) => {
    const e = await onDecide(decision, note || undefined)
    if (decision === 'approved' || !e) onSettled(e)
    if (e) return e
    toast({ title: `${noun[0]?.toUpperCase()}${noun.slice(1)} ${decision === 'approved' ? 'approved' : 'declined'}`, rec })
    return null
  }
  const ask = (close: () => void) => (
    <Why
      title="Reason"
      ask="Reason (optional, the person sees it)"
      onCancel={close}
      onSend={async (note) => {
        const e = await run('refused', note)
        if (!e) close()
        return e
      }}
    />
  )
  if (asking) return <div className="grid min-w-64 text-left">{ask(() => setAsking(false))}</div>
  return (
    <span className="flex gap-2">
      <Btn size="sm" busy={busy} onClick={() => void run('approved')}>
        Approve
      </Btn>
      <Btn
        size="sm"
        variant="outline"
        busy={busy}
        onClick={() => (inline ? setAsking(true) : openModal({ title: `Decline this ${noun}?`, body: ask(closeModal) }))}
      >
        Decline
      </Btn>
    </span>
  )
}

export function whyNot(mine: boolean): string {
  return mine ? 'Yours, so someone else decides' : 'Another department’s lead or an admin decides'
}
