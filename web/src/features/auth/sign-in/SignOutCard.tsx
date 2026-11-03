import { useState } from 'react'
import { Press } from '@/shared/ui/Button'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { roleName } from '@/domain/auth/permissions'
import { COMPANY_NAME, LOGO_HEIGHT } from '@/data/brand'
import { initials } from '@/shared/lib/format'
import { log } from '@/shared/lib/log'
import { AppError } from '@/shared/lib/errors'
import { FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { ArrowIcon, LockIcon, Street } from './SignInArt'
import { Mark } from './Mark'

export function SignOutCard() {
  const { me, account, signOut, can } = useSession()
  const navigate = useGo()
  const stageName = useStageName()
  const [leaving, setLeaving] = useState(false)
  const alert = useFormAlert()

  const leave = async () => {
    setLeaving(true)
    alert.clear()
    try {
      await signOut()
      navigate({ to: '/signin', replace: true })
    } catch (error) {
      alert.fail(error instanceof AppError ? `${error.message} You are still signed in.` : 'Sign-out did not go through. You are still signed in.')
    } finally {
      setLeaving(false)
    }
  }

  return (
    <div className="so">
      <div className="so-art" aria-hidden="true">
        <Street />
        <div className="si-slant" />
      </div>
      <div className="so-body">
        <div className="si-card-mark">
          <Mark height={LOGO_HEIGHT + 28} crop={200} />
        </div>
        <h2 className="mt-3.5 mb-4.5 text-center text-page font-bold tracking-tight">Ready to sign out?</h2>
        <div className="flex items-center gap-4 rounded-md border border-border bg-muted p-3.5">
          <span className="si-tile text-base font-bold" aria-hidden="true">
            {initials(account?.name ?? me.n)}
          </span>
          <span className="min-w-0">
            <b className="block text-base">{account?.name ?? me.n}</b>
            <span className="mt-0.5 block text-13 wrap-anywhere">
              {account ? `${account.email} · ${account.company_name}` : `${roleName(me.r)} · ${me.dep.map(stageName).join(', ') || 'No department'}`}
            </span>
          </span>
        </div>
        <p className="mt-4 mb-5 text-13 leading-[1.55]">
          You {can('all') ? 'can' : 'cannot'} see every order, and {can('pricing') ? 'can' : 'cannot'} see pricing
          and invoices. Your role decides which screens exist at all.
        </p>
        <FormAlert alert={alert} title="Could not sign you out" margin={0} />
        <Press
          className="tf-btn tf-btn--lg mt-1 h-13 w-full text-base font-bold"
          label={leaving ? 'Signing out…' : 'Sign out'}
          busy={leaving}
          onClick={() => {
            leave().catch((error: unknown) => log.error('Sign-out', error))
          }}
        >
          {leaving ? 'Signing out…' : 'Sign out'}
          {leaving ? null : <ArrowIcon />}
        </Press>
        {account ? (
          <Press className="tf-btn tf-btn--outline tf-btn--lg mt-3 h-12 w-full" onClick={() => navigate({ to: '/security' })}>
            Where you’re signed in
          </Press>
        ) : null}
        <p className="si-foot">
          <LockIcon size={16} />
          Secure access to your {COMPANY_NAME} workspace.
        </p>
      </div>
    </div>
  )
}
