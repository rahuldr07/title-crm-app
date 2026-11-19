import { useEffect, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { Press } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { Field, Form, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { AppError } from '@/shared/lib/errors'
import { log } from '@/shared/lib/log'
import {
  acceptInvite,
  checkLink,
  completePasswordReset,
  completeRecovery,
  renewInvite,
  requestPasswordReset,
} from '@/domain/auth/auth.api'
import { ArrowIcon, LockIcon, MailIcon } from './SignInArt'
import { LinkShell } from './LinkShell'
import { BackToSignIn, Badge, Checking, ExpiredCard, Finished, NewPasswordForm, RecoveryForm, Sent } from './LinkCards'
import { emailSchema, linkExpired, tokenFromHash, type LinkPurpose, type LinkState } from './linkFlow'
import { sentence } from './signInFlow'

const box = 'h-12.5 border-control bg-card px-12 py-0 focus:border-primary focus:bg-card'

function useLink(purpose: LinkPurpose) {
  const hash = useRouterState({ select: (s) => s.location.hash })
  const [token] = useState(() => tokenFromHash(hash))
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LinkState>({ kind: 'checking' })

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }, [])

  useEffect(() => {
    let live = true
    const settle = (next: LinkState) => {
      if (live) setState(next)
    }
    if (token.length < 20) {
      settle({ kind: 'expired', renewable: false })
      return () => {
        live = false
      }
    }
    checkLink(token)
      .then((info) => {
        if (info.purpose !== purpose) return settle({ kind: 'expired', renewable: false })
        if (info.renewable) return settle({ kind: 'expired', renewable: true })
        settle({ kind: 'ready', factorNeeded: info.factor_needed ?? false })
      })
      .catch((error: unknown) => {
        if (linkExpired(error)) return settle({ kind: 'expired', renewable: false })
        settle({ kind: 'failed', message: sentence(error, 'The link could not be checked. Try again in a minute.') })
      })
    return () => {
      live = false
    }
  }, [token, purpose, attempt])

  const retry = () => {
    setState({ kind: 'checking' })
    setAttempt((n) => n + 1)
  }

  return { token, state, setState, retry }
}

function Failed({ message, retry }: { message: string; retry: () => void }) {
  return (
    <>
      <Badge>
        <LockIcon />
      </Badge>
      <h1 className="si-welcome">We could not open this link</h1>
      <p className="si-sub" role="alert">
        {message}
      </p>
      <Press className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label="Try again" onClick={retry}>
        Try again
      </Press>
      <BackToSignIn />
    </>
  )
}

function NotSupported() {
  return (
    <>
      <Badge>
        <LockIcon />
      </Badge>
      <h1 className="si-welcome">One more step</h1>
      <p className="si-sub">
        Your account uses an authenticator app or a passkey. Resetting a password with those comes to this screen
        soon. Until then, ask your administrator to reset your second factors.
      </p>
      <BackToSignIn />
    </>
  )
}

export function InvitePage() {
  useTitlePart('page', 'Set your password')
  const { token, state, setState, retry } = useLink('invite')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const alert = useFormAlert()

  const renew = () => {
    alert.clear()
    setBusy(true)
    renewInvite(token)
      .then(() => setState({ kind: 'renewed' }))
      .catch((error: unknown) => alert.fail(sentence(error, 'A new invitation could not be sent. Ask your administrator.')))
      .finally(() => setBusy(false))
  }

  return (
    <LinkShell>
      {state.kind === 'checking' ? <Checking /> : null}
      {state.kind === 'failed' ? <Failed message={state.message} retry={retry} /> : null}
      {state.kind === 'expired' ? <ExpiredCard state={state} renew={renew} busy={busy} again="/signin" alert={alert} /> : null}
      {state.kind === 'renewed' ? (
        <Sent title="Check your email">A new invitation is on its way. The link in it works once, for 24 hours.</Sent>
      ) : null}
      {state.kind === 'ready' && done ? (
        <Finished title="Password set">Your account is ready. Sign in with your work email and the password you just chose.</Finished>
      ) : null}
      {state.kind === 'ready' && !done ? (
        <NewPasswordForm
          title="Welcome aboard"
          lead="Choose a password to finish setting up your account."
          action="Set password"
          submit={async (password) => {
            try {
              await acceptInvite(token, password)
              setDone(true)
            } catch (error) {
              if (linkExpired(error)) return setState({ kind: 'expired', renewable: false })
              throw error
            }
          }}
        />
      ) : null}
    </LinkShell>
  )
}

export function ResetPage() {
  useTitlePart('page', 'Reset your password')
  const { token, state, setState, retry } = useLink('reset')
  const [done, setDone] = useState(false)
  const [needsFactor, setNeedsFactor] = useState(false)
  const alert = useFormAlert()

  return (
    <LinkShell>
      {state.kind === 'checking' ? <Checking /> : null}
      {state.kind === 'failed' ? <Failed message={state.message} retry={retry} /> : null}
      {state.kind === 'expired' ? <ExpiredCard state={state} busy={false} again="/forgot-password" alert={alert} /> : null}
      {state.kind === 'ready' && (state.factorNeeded || needsFactor) ? <NotSupported /> : null}
      {state.kind === 'ready' && !state.factorNeeded && !needsFactor && done ? (
        <Finished title="Password changed">Your other sessions were signed out. Sign in with your new password.</Finished>
      ) : null}
      {state.kind === 'ready' && !state.factorNeeded && !needsFactor && !done ? (
        <NewPasswordForm
          title="Choose a new password"
          lead="Pick something you have not used here before."
          action="Reset password"
          submit={async (password) => {
            try {
              await completePasswordReset(token, password)
              setDone(true)
            } catch (error) {
              if (linkExpired(error)) return setState({ kind: 'expired', renewable: false })
              if (isFactor(error)) return setNeedsFactor(true)
              throw error
            }
          }}
        />
      ) : null}
    </LinkShell>
  )
}

const isFactor = (error: unknown): boolean => error instanceof AppError && (error.code ?? '').startsWith('auth.second_factor')

export function RecoverPage() {
  useTitlePart('page', 'Recover your account')
  const { token, state, setState, retry } = useLink('recovery')
  const [done, setDone] = useState(false)
  const alert = useFormAlert()

  return (
    <LinkShell>
      {state.kind === 'checking' ? <Checking /> : null}
      {state.kind === 'failed' ? <Failed message={state.message} retry={retry} /> : null}
      {state.kind === 'expired' ? <ExpiredCard state={state} busy={false} again="/signin" alert={alert} /> : null}
      {state.kind === 'ready' && done ? (
        <Finished title="Account recovered">Your second factors were removed and every session signed out. Sign in with your new password.</Finished>
      ) : null}
      {state.kind === 'ready' && !done ? (
        <RecoveryForm
          submit={async (current, password) => {
            try {
              await completeRecovery(token, current, password)
              setDone(true)
            } catch (error) {
              if (linkExpired(error)) return setState({ kind: 'expired', renewable: false })
              throw error
            }
          }}
        />
      ) : null}
    </LinkShell>
  )
}

export function ForgotPage() {
  useTitlePart('page', 'Forgot password')
  const form = useZodForm(emailSchema, { email: '' })
  const alert = useFormAlert()
  const [sent, setSent] = useState<string | null>(null)
  const busy = form.formState.isSubmitting

  const submit = async ({ email }: { email: string }) => {
    alert.clear()
    try {
      await requestPasswordReset(email.trim())
      setSent(email.trim())
    } catch (error) {
      alert.fail(sentence(error, 'The request could not be sent. Try again in a minute.'))
    }
  }

  return (
    <LinkShell>
      {sent ? (
        <Sent title="Check your email">
          If an account exists for <b className="si-strong">{sent}</b>, a reset link is on its way. It works once, for 30 minutes.
        </Sent>
      ) : (
        <>
          <Badge>
            <MailIcon />
          </Badge>
          <h1 className="si-welcome">Forgot your password?</h1>
          <p className="si-sub">Enter your work email and we will send you a link to choose a new one.</p>
          <Form form={form} onSubmit={(v) => void submit(v).catch((e: unknown) => log.error('Reset', e))} className="si-form" guard={false}>
            <Field label="Work email" id="si-email" name="email">
              <div className="si-inp">
                <MailIcon />
                <Input field className={box} type="email" autoComplete="username" required autoFocus placeholder="name@company.com" />
              </div>
            </Field>
            <FormAlert alert={alert} title="Could not send the link" margin={0} />
            <Press submit className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label={busy ? 'Sending…' : 'Email me a reset link'} busy={busy}>
              {busy ? 'Sending…' : 'Email me a reset link'}
              {busy ? null : <ArrowIcon />}
            </Press>
          </Form>
          <BackToSignIn />
        </>
      )}
    </LinkShell>
  )
}
