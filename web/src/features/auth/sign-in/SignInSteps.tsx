import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconButton, Press } from '@/shared/ui/Button'
import { Checkbox, Input } from '@/shared/ui/Controls'
import { Field, Form, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { confirmEmailCode, resendEmailCode, signIn } from '@/domain/auth/auth.api'
import { log } from '@/shared/lib/log'
import { ArrowIcon, EyeIcon, LockIcon, MailIcon } from './SignInArt'
import { CodeBoxes } from './CodeBoxes'
import { signInSchema } from './signInSchema'
import {
  CODE_LENGTH,
  RESEND_SECONDS,
  companiesIn,
  companyLabel,
  maskEmail,
  nextStage,
  noService,
  sentence,
  type Stage,
} from './signInFlow'

export type Values = { email: string; password: string; remember: boolean }

const box = 'h-12.5 border-(--si-line) bg-card px-12 py-0 focus:border-(--si-teal) focus:bg-card'

const handled =
  <A extends unknown[]>(fn: (...args: A) => Promise<void>) =>
  (...args: A): void => {
    fn(...args).catch((error: unknown) => log.error('Sign-in', error))
  }

export function PasswordStep({
  company,
  onStage,
  onNoService,
  onSignedIn,
}: {
  company: string
  onStage: (stage: Stage, values: Values) => void
  onNoService: (values: Values) => Promise<string | null>
  onSignedIn: () => Promise<void>
}) {
  const form = useZodForm(signInSchema, { email: '', password: '', remember: false })
  const busy = form.formState.isSubmitting
  const alert = useFormAlert()
  const [showPassword, setShowPassword] = useState(false)
  const [forgot, setForgot] = useState(false)

  const submit = async (values: Values) => {
    alert.clear()
    try {
      const step = await signIn(values.email.trim(), values.password, values.remember)
      if (step === 'signed_in') return await onSignedIn()
      onStage(nextStage(step, values.email.trim()), values)
    } catch (error) {
      const companies = companiesIn(error)
      if (companies.length) return onStage({ kind: 'company', companies }, values)
      if (noService(error)) {
        const refused = await onNoService(values)
        if (refused) alert.fail(refused)
        return
      }
      alert.fail(sentence(error, 'That email and password did not match.'))
    }
  }

  return (
    <>
      <h2 className="si-welcome">Welcome back</h2>
      <p className="si-sub">Sign in to your {company} workspace</p>
      <Form form={form} onSubmit={handled(submit)} className="si-form" guard={false}>
        <Field label="Work Email" id="si-email" name="email">
          <div className="si-inp">
            <MailIcon />
            <Input field className={box} type="email" autoComplete="username" required autoFocus placeholder="name@company.com" />
          </div>
        </Field>
        <Field label="Password" id="si-password" name="password">
          <div className="si-inp">
            <LockIcon />
            <Input
              field
              className={box}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              placeholder="Enter your password"
            />
            <IconButton
              className="si-eye"
              label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
            >
              <EyeIcon off={showPassword} />
            </IconButton>
          </div>
        </Field>
        <div className="si-row">
          <Field layout="wrap" className="si-check" label="Keep me signed in on this device" name="remember">
            <Checkbox field className="data-[state=checked]:bg-(--si-teal)" />
          </Field>
          <Press className="si-link" aria-expanded={forgot} onClick={() => setForgot((v) => !v)}>
            Forgot password?
          </Press>
        </div>
        {forgot ? (
          <p className="si-note" role="status">
            Ask your company administrator to send you a reset link. It arrives by email and works for
            30 minutes.
          </p>
        ) : null}
        <FormAlert alert={alert} title="Could not sign you in" margin={0} />
        <Press submit className="si-submit" label={busy ? 'Signing in…' : 'Sign in'} disabled={busy}>
          {busy ? <span className="si-spin" aria-hidden="true" /> : null}
          {busy ? 'Signing in…' : 'Sign in'}
          {busy ? null : <ArrowIcon />}
        </Press>
      </Form>
    </>
  )
}

export function CompanyStep({
  companies,
  values,
  onBack,
  onStage,
  onSignedIn,
}: {
  companies: string[]
  values: Values
  onBack: () => void
  onStage: (stage: Stage) => void
  onSignedIn: () => Promise<void>
}) {
  const alert = useFormAlert()
  const [busy, setBusy] = useState<string | null>(null)

  const pick = async (company: string) => {
    alert.clear()
    setBusy(company)
    try {
      const step = await signIn(values.email.trim(), values.password, values.remember, company)
      if (step === 'signed_in') return await onSignedIn()
      onStage(nextStage(step, values.email.trim()))
    } catch (error) {
      alert.fail(sentence(error, 'That company would not sign you in. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <h2 className="si-welcome">Choose a workspace</h2>
      <p className="si-sub">{values.email} belongs to more than one company.</p>
      <ul className="si-pick">
        {companies.map((company) => (
          <li key={company}>
            <Press className="si-pick-row" label={`Sign in to ${companyLabel(company)}`} disabled={busy !== null} onClick={handled(() => pick(company))}>
              <span className="si-tile si-pick-tile" aria-hidden="true">
                {companyLabel(company).slice(0, 1)}
              </span>
              <span className="si-pick-name">
                <b>{companyLabel(company)}</b>
                <span>{company}</span>
              </span>
              {busy === company ? <span className="si-spin si-spin-ink" aria-hidden="true" /> : <ArrowIcon />}
            </Press>
          </li>
        ))}
      </ul>
      <FormAlert alert={alert} title="Could not sign you in" margin={0} />
      <Press className="si-back" onClick={onBack}>
        ← Use a different email
      </Press>
    </>
  )
}

export function CodeStep({
  email,
  onBack,
  onSignedIn,
}: {
  email: string
  onBack: () => void
  onSignedIn: () => Promise<void>
}) {
  const queryClient = useQueryClient()
  const alert = useFormAlert()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [sends, setSends] = useState(1)
  const [left, setLeft] = useState(RESEND_SECONDS)

  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [sends])

  const confirm = async (value: string) => {
    if (value.length !== CODE_LENGTH || busy) return
    alert.clear()
    setBusy(true)
    try {
      await confirmEmailCode(value)
      await queryClient.resetQueries()
      await onSignedIn()
    } catch (error) {
      setCode('')
      alert.fail(sentence(error, 'That code did not match. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    alert.clear()
    try {
      await resendEmailCode()
      setLeft(RESEND_SECONDS)
      setSends((n) => n + 1)
      setCode('')
    } catch (error) {
      alert.fail(sentence(error, 'The code could not be sent again. Try in a minute.'))
    }
  }

  return (
    <>
      <div className="si-badge" aria-hidden="true">
        <MailIcon />
      </div>
      <h2 className="si-welcome">Check your email</h2>
      <p className="si-sub">
        This browser is new to your account, so we sent a 6-digit code to <b className="si-strong">{maskEmail(email)}</b>.
      </p>
      <form
        className="si-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void confirm(code)
        }}
      >
        <CodeBoxes value={code} onChange={setCode} onComplete={(value) => void confirm(value)} disabled={busy} invalid={!!alert.fault} />
        <FormAlert alert={alert} title="Could not sign you in" margin={0} />
        <Press submit className="si-submit" label={busy ? 'Checking…' : 'Verify and sign in'} disabled={busy || code.length !== CODE_LENGTH}>
          {busy ? <span className="si-spin" aria-hidden="true" /> : null}
          {busy ? 'Checking…' : 'Verify and sign in'}
        </Press>
      </form>
      <p className="si-resend">
        Didn’t get it? Check spam, or{' '}
        {left > 0 ? (
          <span>send a new code in {left}s</span>
        ) : (
          <Press className="si-link" onClick={handled(resend)}>
            send a new code
          </Press>
        )}
        .
      </p>
      <p className="si-hint">The code works once, for 10 minutes. You won’t be asked again on this browser.</p>
      <Press className="si-back" onClick={onBack}>
        ← Back to sign in
      </Press>
    </>
  )
}

export function FactorStep({ onBack }: { onBack: () => void }) {
  return (
    <>
      <div className="si-badge" aria-hidden="true">
        <LockIcon />
      </div>
      <h2 className="si-welcome">One more step</h2>
      <p className="si-sub">
        Your account uses an authenticator app or a passkey. Signing in with those comes to this screen
        soon; until then, ask your administrator to reset your second factors.
      </p>
      <Press className="si-submit" onClick={onBack}>
        Back to sign in
      </Press>
    </>
  )
}
