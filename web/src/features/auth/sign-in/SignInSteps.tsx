import { useEffect, useRef, useState } from 'react'
import { Press } from '@/shared/ui/Button'
import { Checkbox } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { PasswordInput } from '@/shared/ui/PasswordInput'
import { Field, Form, FormAlert } from '@/shared/ui/Form'
import { useGo } from '@/shared/hooks/useGo'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { confirmEmailCode, resendEmailCode, signIn } from '@/domain/auth/auth.api'
import { log } from '@/shared/lib/log'
import { AppError } from '@/shared/lib/errors'
import { initials } from '@/shared/lib/format'
import type { LastSeen } from '@/domain/auth/lastSeen'
import { ArrowIcon, BackIcon, LockIcon, MailIcon } from './SignInArt'
import { CodeBoxes } from './CodeBoxes'
import { signInSchema } from './signInSchema'
import {
  CODE_MISSED,
  RESEND_SECONDS,
  companiesIn,
  companyLabel,
  maskEmail,
  isComplete,
  nextStage,
  noService,
  sentence,
  signInRefusal,
  tooManyCodes,
  wrongStep,
  type Stage,
} from './signInFlow'
import { blockedBy } from '@/shared/lib/buttonProps'

export type Values = { email: string; password: string; remember: boolean }

const box = 'h-12.5 border-control bg-card px-12 py-0 focus:border-primary focus:bg-card'

const handled =
  <A extends unknown[]>(fn: (...args: A) => Promise<void>) =>
  (...args: A): void => {
    fn(...args).catch((error: unknown) => log.error('Sign-in', error))
  }

export function PasswordStep({
  onStage,
  onNoService,
  onSignedIn,
  serverAnswered,
  notice,
  returning,
  onNotYou,
}: {
  notice?: string | undefined
  returning: LastSeen | null
  onNotYou: () => void
  onStage: (stage: Stage, values: Values) => void
  onNoService: (values: Values) => Promise<string | null>
  onSignedIn: () => Promise<void>
  serverAnswered: boolean
}) {
  const form = useZodForm(signInSchema, { email: returning?.email ?? '', password: '', remember: false })
  const busy = form.formState.isSubmitting
  const go = useGo()
  const alert = useFormAlert()
  const failAlert = alert.fail

  useEffect(() => {
    if (notice) failAlert(notice)
  }, [notice, failAlert])

  const submit = async (values: Values) => {
    alert.clear()
    let step: Awaited<ReturnType<typeof signIn>>
    try {
      step = await signIn(values.email.trim(), values.password, values.remember)
    } catch (error) {
      const companies = companiesIn(error)
      if (companies.length) return onStage({ kind: 'company', companies }, values)
      if (noService(error, serverAnswered)) {
        const refused = await onNoService(values)
        if (refused) alert.fail(refused)
        return
      }
      const refused = signInRefusal(error)
      if (refused) {
        if (error instanceof AppError && error.status === 401) {
          form.setError('password', { type: 'server', message: refused })
          form.setFocus('password')
        } else alert.fail(refused)
        return
      }
      alert.fail(sentence(error, 'That email and password did not match.'))
      return
    }
    await finish(step, values)
  }

  const finish = async (step: Awaited<ReturnType<typeof signIn>>, values: Values) => {
    if (step !== 'signed_in') return onStage(nextStage(step, values.email.trim()), values)
    try {
      await onSignedIn()
    } catch (error) {
      alert.fail(sentence(error, 'You are signed in, but your account could not be read. Try again in a moment.'))
    }
  }

  const notYou = () => {
    form.setValue('email', '')
    onNotYou()
  }

  return (
    <>
      <h1 className="si-welcome" tabIndex={-1}>{returning ? 'Welcome back' : 'Sign in'}</h1>
      {returning ? null : <p className="si-sub">Use the work email your admin invited.</p>}
      <Form form={form} onSubmit={handled(submit)} className="si-form" guard={false}>
        {returning ? (
          <div className="si-who">
            <Input bare label="Username" className="sr-only" type="email" autoComplete="username" tabIndex={-1} readOnly value={returning.email} onChange={() => undefined} />
            <span className="si-who-av" aria-hidden="true">{initials(returning.name)}</span>
            <span className="si-who-text">
              <b>{returning.name}</b>
              <span>{maskEmail(returning.email)}</span>
            </span>
            <Press className="tf-btn tf-btn--link text-13" onClick={notYou}>
              Not you?
            </Press>
          </div>
        ) : (
          <Field label="Work email" id="si-email" name="email">
            <div className="si-inp">
              <MailIcon />
              <Input field className={box} type="email" autoComplete="username" required autoFocus placeholder="name@company.com" />
            </div>
          </Field>
        )}
        <Field label="Password" id="si-password" name="password">
          <PasswordInput field required autoFocus={!!returning} placeholder="Enter your password" />
        </Field>
        <div className="si-row">
          <Field layout="wrap" className="si-check pointer-coarse:min-h-11 max-sm:min-h-11" label="Stay signed in on this computer (up to 24 hours)" name="remember">
            <Checkbox field className="data-[state=checked]:bg-primary" />
          </Field>
          <Press className="tf-btn tf-btn--link min-h-6 text-13 font-semibold" onMouseDown={(event) => event.preventDefault()} onClick={() => go({ to: '/forgot-password' })}>
            Forgot password?
          </Press>
        </div>
        <FormAlert alert={alert} title="Could not sign you in" margin={0} />
        <Press submit className="tf-btn tf-btn--primary mt-1 h-12 w-full" label={busy ? 'Signing in…' : 'Sign in'} busy={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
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
  onBack: (notice?: string) => void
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
      if (step === 'signed_in') await onSignedIn()
      else onStage(nextStage(step, values.email.trim()))
    } catch (error) {
      const stale = wrongStep(error)
      if (stale) return onBack(stale)
      alert.fail(sentence(error, 'That company would not sign you in. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <h1 className="si-welcome" tabIndex={-1}>Choose a workspace</h1>
      <p className="si-sub">{values.email} belongs to more than one company.</p>
      <ul className="si-pick">
        {companies.map((company) => (
          <li key={company}>
            <Press className="si-pick-row" label={`Sign in to ${companyLabel(company)}`} busy={busy === company} {...blockedBy(busy !== null && busy !== company && 'Another action is running.')} onClick={handled(() => pick(company))}>
              <span className="si-tile si-pick-tile" aria-hidden="true">
                {companyLabel(company).slice(0, 1)}
              </span>
              <span className="si-pick-name">
                <b>{companyLabel(company)}</b>
                <span>{company}</span>
              </span>
              {busy === company ? <span className="tf-spinner text-lg text-primary" aria-hidden="true" /> : <ArrowIcon />}
            </Press>
          </li>
        ))}
      </ul>
      <FormAlert alert={alert} title="Could not sign you in" margin={0} />
      <Press className="tf-btn tf-btn--ghost mx-auto mt-4.5 flex" label="Use a different email" onClick={() => onBack()}>
        <BackIcon />
        Use a different email
      </Press>
    </>
  )
}

export function CodeStep({
  email,
  onBack,
  onStage,
  onSignedIn,
}: {
  email: string
  onBack: (notice?: string) => void
  onStage: (stage: Stage) => void
  onSignedIn: () => Promise<void>
}) {
  const alert = useFormAlert()
  const [capped, setCapped] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const [sends, setSends] = useState(1)
  const [left, setLeft] = useState(RESEND_SECONDS)

  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [sends])

  const confirm = async (value: string) => {
    if (!isComplete(value) || working.current) return
    working.current = true
    alert.clear()
    setBusy(true)
    let accepted = false
    try {
      const step = await confirmEmailCode(value)
      accepted = true
      if (step !== 'signed_in') return onStage(nextStage(step, email))
      await onSignedIn()
    } catch (error) {
      const stale = accepted ? null : wrongStep(error)
      if (stale) return onBack(stale)
      if (!accepted) setCode('')
      alert.fail(
        accepted
          ? sentence(error, 'You are signed in, but your account could not be read. Try again in a moment.')
          : sentence(error, CODE_MISSED),
      )
    } finally {
      working.current = false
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
      const stale = wrongStep(error)
      if (stale) return onBack(stale)
      if (tooManyCodes(error)) setCapped(true)
      alert.fail(sentence(error, 'The code could not be sent again. Try in a minute.'))
    }
  }

  return (
    <>
      <div className="si-badge" aria-hidden="true">
        <MailIcon />
      </div>
      <h1 className="si-welcome" tabIndex={-1}>Check your email</h1>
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
        <Press submit className="tf-btn tf-btn--primary mt-1 h-12 w-full" label={busy ? 'Checking…' : 'Verify and sign in'} busy={busy} disabled={!isComplete(code)} why="Enter all six digits of the code.">
          {busy ? 'Checking…' : 'Verify and sign in'}
        </Press>
      </form>
      <p className="si-resend">
        Didn’t get it? Check spam, or{' '}
        {capped ? (
          <span>no more codes can be sent for now</span>
        ) : left > 0 ? (
          <span>send a new code in {left}s</span>
        ) : (
          <Press className="tf-btn tf-btn--link min-h-6 text-13 font-semibold text-primary" onClick={handled(resend)}>
            send a new code
          </Press>
        )}
        .
      </p>
      <p className="si-hint">The code works once, for 10 minutes. You won’t be asked again on this browser.</p>
      <Press className="tf-btn tf-btn--ghost mx-auto mt-4.5 flex" label="Back to sign in" onClick={() => onBack()}>
        <BackIcon />
        Back to sign in
      </Press>
    </>
  )
}

export function FactorStep({ enrol, onBack }: { enrol: boolean; onBack: (notice?: string) => void }) {
  return (
    <>
      <div className="si-badge" aria-hidden="true">
        <LockIcon />
      </div>
      <h1 className="si-welcome" tabIndex={-1}>{enrol ? 'Set up your second sign-in step' : 'One more step'}</h1>
      <p className="si-sub">
        {enrol
          ? 'Your company asks for an authenticator app or a passkey, and this screen cannot set one up yet. Your email code is accepted, but you cannot finish signing in here until a company admin gives you a way in. Ask them for help, or sign in on a browser where you already have a second step.'
          : 'Your account uses an authenticator app or a passkey. Signing in with those comes to this screen soon; until then, ask your administrator to reset your second factors.'}
      </p>
      <Press className="tf-btn tf-btn--primary mt-1 h-12 w-full" onClick={() => onBack()}>
        Back to sign in
      </Press>
    </>
  )
}
