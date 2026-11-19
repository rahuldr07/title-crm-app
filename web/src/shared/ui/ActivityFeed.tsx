import { useState, type ReactNode } from 'react'
import { Avatar } from './Avatar'
import { Btn } from './Button'
import { Input } from './Controls'
import { Fault } from './Fault'
import { Glyph } from './IntentIcon'

export interface FeedEntry { id: string; who: string | null; text: ReactNode; quote?: ReactNode; when: ReactNode; kind?: 'move' | 'note' | 'charge' | 'waiting' | 'rating'; action?: ReactNode }

export function ActivityFeed({ label, entries, empty }: { label: string; entries: FeedEntry[]; empty: string }) {
  if (!entries.length) return <p className="tf-muted m-0">{empty}</p>
  return (
    <ul className="tf-feed" aria-label={label}>
      {entries.map((e) => (
        <li key={e.id} data-kind={e.kind}>
          {e.who ? (
            <Avatar small name={e.who} />
          ) : (
            <span className="tf-avatar tf-avatar--sm" aria-hidden="true">
              <Glyph>
                <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
                <path d="M5.5 6.5h5M5.5 9.5h3" />
              </Glyph>
            </span>
          )}
          <div className="tf-feed__main">
            <p>
              <b>{e.who ?? 'Title CRM'}</b> {e.text}
            </p>
            {e.quote ? <div className="tf-feed__quote">{e.quote}</div> : null}
            <span className="tf-feed__when">{e.when}</span>
          </div>
          {e.action ? <div className="tf-feed__action">{e.action}</div> : null}
        </li>
      ))}
    </ul>
  )
}

export function Composer({ label, placeholder, send, onSend }: { label: string; placeholder?: string; send: string; onSend: (text: string) => Promise<string | null> }) {
  const [text, setText] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (form: HTMLFormElement) => {
    if (busy) return
    const said = text.trim()
    if (!said) return setFault('Write a note first.')
    setBusy(true)
    try {
      const e = await onSend(said)
      setFault(e)
      if (e) return
      setText('')
      form.querySelector('input')?.focus()
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="tf-composer"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(e.currentTarget)
      }}
    >
      <Fault text={fault} />
      <div>
        <Input label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        <Btn variant="outline" submit busy={busy}>
          {send}
        </Btn>
      </div>
    </form>
  )
}
