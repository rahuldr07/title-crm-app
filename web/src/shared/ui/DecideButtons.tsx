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
          <Banner kind="d" icon="⚑" margin="0 0 12px">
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
  onDecide,
}: {
  can: boolean
  why: string
  busy: boolean
  noun: string
  onDecide: (decision: Outcome, note?: string) => Promise<string | null>
}) {
  const { openModal, closeModal, toast } = useUi()
  if (!can) return <span className="gr text-label">{why}</span>
  const run = async (decision: Outcome, note?: string) => {
    const e = await onDecide(decision, note || undefined)
    if (e) return e
    toast(`${noun} ${decision}`)
    return null
  }
  return (
    <span className="flex gap-2">
      <Btn size="sm" busy={busy} onClick={() => void run('approved').then((e) => e && toast(e))}>
        Approve
      </Btn>
      <Btn
        size="sm"
        variant="outline"
        busy={busy}
        onClick={() =>
          openModal({
            title: `Refuse this ${noun}?`,
            body: (
              <Why
                title="Reason"
                ask="Reason (optional, the person sees it)"
                onCancel={closeModal}
                onSend={async (note) => {
                  const e = await run('refused', note)
                  if (!e) closeModal()
                  return e
                }}
              />
            ),
          })
        }
      >
        Refuse
      </Btn>
    </span>
  )
}

export function whyNot(mine: boolean): string {
  return mine ? 'Yours, so someone else decides' : 'Another department’s lead or an admin decides'
}
