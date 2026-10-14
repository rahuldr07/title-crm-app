import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { endImpersonation } from '@/domain/auth/auth.api'
import { Btn } from '@/shared/ui/Button'
import { istInstant } from '@/domain/auth/security'
import { AppError } from '@/shared/lib/errors'

export function ImpersonationBanner() {
  const { account } = useSession()
  const [busy, setBusy] = useState(false)
  const [fault, setFault] = useState<string | null>(null)
  const info = account?.impersonation
  if (!info) return null

  const end = async () => {
    setBusy(true)
    setFault(null)
    try {
      await endImpersonation()
      window.location.assign('/signin')
    } catch (e) {
      setFault(e instanceof AppError ? e.message : 'The session could not be ended. Try again.')
      setBusy(false)
    }
  }

  return (
    <div className="bnr r" role="region" aria-label="Support session">
      <span className="bi">⚠</span>
      <div>
        <div className="bt">Support session: {info.by_name} is acting as {account.name}</div>
        Reason: {info.reason}. Ends {istInstant(info.ends_at)}. Everything done here is logged.
        {fault ? <div role="alert">{fault}</div> : null}
      </div>
      <div className="ba">
        <Btn disabled={busy} onClick={() => void end()}>
          {busy ? 'Ending…' : 'End session'}
        </Btn>
      </div>
    </div>
  )
}
