import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { requestPasswordReset, unlock } from '@/domain/auth/auth.api'
import { Btn, Press } from '@/shared/ui/Button'
import { Field } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { PasswordInput } from '@/shared/ui/PasswordInput'
import { initials } from '@/shared/lib/format'
import { useRouterState } from '@tanstack/react-router'
import { itemAt } from '@/shared/lib/navMenu'
import { useUi } from '@/shared/ui/UiProvider'
import { maskEmail, sentence, signInRefusal } from '@/features/auth/sign-in/signInFlow'
import { Icon } from './navIcons'
import { AppError } from '@/shared/lib/errors'
import { wallNow } from '@/shared/lib/clock'
import { setTitlePart, titleOf } from '@/shared/lib/docTitle'
import { unsavedLabel, useUnsavedTotal } from '@/shared/lib/draft'
import { useGo } from '@/shared/hooks/useGo'

const clock = (zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
const IST = clock('Asia/Kolkata')
const ET = clock('America/New_York')
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })

export default function LockScreen() {
  const { identity, account, roleLabel, signOut } = useSession()
  const queryClient = useQueryClient()
  const navigate = useGo()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const [lockedAt] = useState(wallNow)
  const [at, setAt] = useState(wallNow)
  const [view, setView] = useState<'unlock' | 'reset' | 'sent'>('unlock')
  const [sending, setSending] = useState(false)
  const field = useRef<HTMLDivElement>(null)
  const { ask } = useUi()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const section = itemAt(pathname)?.label
  const unsaved = useUnsavedTotal()
  const name = identity?.name ?? ''
  const first = name.split(' ')[0] ?? ''
  const kept = [section ? `${section} (open)` : null, unsaved ? unsavedLabel(unsaved) : null].filter((item): item is string => item !== null)

  useEffect(() => {
    const prior = titleOf('page')
    setTitlePart('page', section)
    return () => {
      setTitlePart('page', prior)
    }
  }, [section])

  useEffect(() => {
    let timer = 0
    const tick = () => {
      const now = wallNow()
      setAt(now)
      timer = window.setTimeout(tick, 60_000 - (now.getTime() % 60_000) + 50)
    }
    timer = window.setTimeout(tick, 60_000 - (wallNow().getTime() % 60_000) + 50)
    return () => window.clearTimeout(timer)
  }, [])

  const submit = async () => {
    if (busy) return
    if (!password) {
      setFault('Enter your password to unlock.')
      field.current?.querySelector('input')?.focus()
      return
    }
    setBusy(true)
    setFault(null)
    try {
      await unlock(password)
      setPassword('')
      await queryClient.invalidateQueries()
    } catch (error) {
      if (error instanceof AppError && error.code === 'auth.password_disabled') {
        setFault('Your password was switched off after too many wrong tries. Choose Forgot password to set a new one.')
        return
      }
      const ended = error instanceof AppError && error.status === 401
      if (ended) {
        await signOut().catch(() => null)
        navigate({ to: '/signin', replace: true })
        return
      }
      setFault(
        signInRefusal(error) ??
          (error instanceof AppError && error.status === 422 ? "That password didn't match. Five wrong tries sign you out." : 'Could not unlock. Try again.'),
      )
    } finally {
      setBusy(false)
    }
  }

  const mask = maskEmail(identity?.email ?? '')

  const sendReset = async () => {
    if (sending || !identity?.email) return
    setSending(true)
    setFault(null)
    try {
      await requestPasswordReset(identity.email)
      setView('sent')
    } catch (error) {
      setFault(sentence(error, 'The request could not be sent. Try again in a minute.'))
    } finally {
      setSending(false)
    }
  }

  const out = () => {
    signOut()
      .then(() => navigate({ to: '/signin', replace: true }))
      .catch(() => setFault('Could not sign out. Check your connection and try again.'))
  }

  const leave = () => {
    if (!unsaved) return out()
    ask({
      intent: 'loss',
      title: 'Sign out anyway?',
      body: `You have ${unsavedLabel(unsaved)}. Sign out anyway?`,
      confirm: 'Sign out',
      cancel: 'Stay locked',
      onConfirm: out,
    })
  }

  return (
    <div className="tf-lock" role="dialog" aria-modal="true" aria-labelledby="lk-title">
      <h1 id="lk-title" className="sr-only">Session locked</h1>
      <div className="tf-lock__clock">
        <time className="tf-lock__time" dateTime={at.toISOString()}>{IST.format(at)}</time>
        <span className="tf-lock__chips">
          <span>IST {IST.format(at)}</span>
          <span>ET {ET.format(at)}</span>
          <span>{DAY.format(at)}</span>
        </span>
      </div>
      <form
        className="tf-lock__card"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void (view === 'unlock' ? submit() : sendReset())
        }}
      >
        <div className="tf-lock__who">
          <span className="tf-avatar tf-avatar--brand tf-avatar--lg" aria-hidden="true">
            {name ? initials(name) : <Icon name="users" />}
          </span>
          <div>
            <b>{name || 'Locked'}</b>
            <span>{['Locked at ' + IST.format(lockedAt) + ' IST', account ? roleLabel : null].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
        {view === 'unlock' ? (
          <>
            <div className="tf-lock__kept">
              {kept.length ? (
                <>
                  <p>Everything you had open is kept:</p>
                  <ul>
                    {kept.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Your work is still open.</p>
              )}
            </div>
            <div ref={field}>
            <Field label="Password">
              <Input bare label="Username" className="sr-only" type="email" autoComplete="username" tabIndex={-1} readOnly value={identity?.email ?? ''} onChange={() => undefined} />
              <PasswordInput
                field
                autoFocus
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                {...(fault ? { 'aria-invalid': true, 'aria-describedby': 'lk-fault' } : {})}
              />
            </Field>
            </div>
            {fault ? (
              <p className="tf-error" role="alert" id="lk-fault">
                {fault}
              </p>
            ) : null}
            <Btn submit busy={busy} className="h-12 w-full">
              {busy ? 'Unlocking…' : 'Unlock'}
            </Btn>
            <div className="tf-lock__links">
              <Press className="tf-btn tf-btn--link" onClick={() => setView('reset')}>
                Forgot password?
              </Press>
              <Press className="tf-btn tf-btn--link" onClick={leave}>
                {first ? `Not ${first}? Sign out` : 'Sign out instead'}
              </Press>
            </div>
          </>
        ) : (
          <>
            <div className="tf-lock__kept">
              <p role="status">
                {view === 'sent'
                  ? `If an account exists for ${mask}, a reset link is on its way. It works once, for 30 minutes. You stay locked until you unlock or sign in again.`
                  : `Email a reset link to ${mask}`}
              </p>
            </div>
            {fault ? (
              <p className="tf-error" role="alert">
                {fault}
              </p>
            ) : null}
            {view === 'reset' ? (
              <Btn submit busy={sending} className="h-12 w-full">
                {sending ? 'Sending…' : 'Send'}
              </Btn>
            ) : null}
            <div className="tf-lock__links">
              <Press className="tf-btn tf-btn--link" onClick={() => { setView('unlock'); setFault(null) }}>
                Back
              </Press>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
