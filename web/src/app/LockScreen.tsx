import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { unlock } from '@/domain/auth/auth.api'
import { Btn, Press } from '@/shared/ui/Button'
import { PasswordInput } from '@/shared/ui/PasswordInput'
import { initials } from '@/shared/lib/format'
import { Icon } from './navIcons'
import { AppError } from '@/shared/lib/errors'
import { wallNow } from '@/shared/lib/clock'
import { titleOf } from '@/shared/lib/docTitle'
import { unsavedLabel, useUnsavedTotal } from '@/shared/lib/draft'
import { useGo } from '@/shared/hooks/useGo'

const clock = (zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
const IST = clock('Asia/Kolkata')
const ET = clock('America/New_York')
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })

export function LockScreen() {
  const { identity, account, roleLabel, signOut } = useSession()
  const queryClient = useQueryClient()
  const navigate = useGo()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const [lockedAt] = useState(wallNow)
  const [at, setAt] = useState(wallNow)
  const field = useRef<HTMLDivElement>(null)
  const unsaved = useUnsavedTotal()
  const name = identity?.name ?? ''
  const first = name.split(' ')[0] ?? ''
  const page = titleOf('page')
  const kept = [page ? `${page} (open)` : null, unsaved ? unsavedLabel(unsaved) : null].filter((item): item is string => item !== null)

  useEffect(() => {
    const timer = setInterval(() => setAt(wallNow()), 15_000)
    return () => clearInterval(timer)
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
      const ended = error instanceof AppError && error.status === 401
      if (ended) {
        await signOut().catch(() => null)
        navigate({ to: '/signin', replace: true })
        return
      }
      setFault(error instanceof AppError && error.status === 422 ? 'That password did not match. Five wrong tries sign you out.' : 'Could not unlock. Try again.')
    } finally {
      setBusy(false)
    }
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
          void submit()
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
          <div className="tf-field">
            <span className="tf-label" aria-hidden="true">
              Password
            </span>
            <PasswordInput
              label="Password"
              autoFocus
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              {...(fault ? { 'aria-invalid': true } : {})}
            />
          </div>
        </div>
        {fault ? (
          <p className="tf-error" role="alert">
            {fault}
          </p>
        ) : null}
        <Btn submit busy={busy} className="h-12 w-full">
          {busy ? 'Unlocking…' : 'Unlock'}
        </Btn>
        <div className="tf-lock__links">
          <Press className="tf-btn tf-btn--link" onClick={() => navigate({ to: '/forgot-password' })}>
            Forgot password?
          </Press>
          <Press
            className="tf-btn tf-btn--link"
            onClick={() => {
              signOut()
                .then(() => navigate({ to: '/signin', replace: true }))
                .catch(() => setFault('Could not sign out. Check your connection and try again.'))
            }}
          >
            {first ? `Not ${first}? Sign out` : 'Sign out instead'}
          </Press>
        </div>
      </form>
    </div>
  )
}
