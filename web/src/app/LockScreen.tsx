import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { unlock } from '@/domain/auth/auth.api'
import { Press } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { initials } from '@/shared/lib/format'
import { AppError } from '@/shared/lib/errors'
import { useGo } from '@/shared/hooks/useGo'

export function LockScreen() {
  const { identity, signOut } = useSession()
  const queryClient = useQueryClient()
  const navigate = useGo()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const name = identity?.name ?? ''
  const first = name.split(' ')[0] ?? ''

  const submit = async () => {
    if (!password || busy) return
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
    <div className="lk" role="dialog" aria-modal="true" aria-labelledby="lk-title">
      <form
        className="lk-card"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <span className="lk-ava" aria-hidden="true">
          {name ? initials(name) : '⚿'}
        </span>
        <h2 className="lk-title" id="lk-title">
          {first ? `Welcome back, ${first}` : 'Welcome back'}
        </h2>
        <p className="lk-sub">You were away for a while, so we locked your session. Your work is still here.</p>
        <Input
          label="Password"
          className="lk-inp"
          type="password"
          autoComplete="current-password"
          autoFocus
          placeholder="Enter your password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          {...(fault ? { 'aria-invalid': true } : {})}
        />
        {fault ? (
          <p className="lk-fault" role="alert">
            {fault}
          </p>
        ) : null}
        <Press submit className="si-submit" label={busy ? 'Unlocking…' : 'Unlock'} busy={busy} disabled={!password} why="Type your password to unlock.">
          {busy ? 'Unlocking…' : 'Unlock'}
        </Press>
        <Press
          className="si-back"
          onClick={() => {
            signOut()
              .then(() => navigate({ to: '/signin', replace: true }))
              .catch(() => setFault('Could not sign out. Check your connection and try again.'))
          }}
        >
          {first ? `Not ${first}? Sign out` : 'Sign out instead'}
        </Press>
      </form>
    </div>
  )
}
