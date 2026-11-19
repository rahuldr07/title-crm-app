import { useState, type ReactNode } from 'react'
import { IconButton, Press } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { Field, Form, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useGo } from '@/shared/hooks/useGo'
import { log } from '@/shared/lib/log'
import { ArrowIcon, BackIcon, EyeIcon, LockIcon, MailIcon } from './SignInArt'
import { sentence } from './signInFlow'
import { PASSWORD_MIN, newPasswordSchema, recoverySchema, strengthOf, type LinkState } from './linkFlow'

const box = 'h-12.5 border-control bg-card px-12 py-0 focus:border-primary focus:bg-card'

export function Badge({ children }: { children: ReactNode }) {
  return (
    <div className="si-badge" aria-hidden="true">
      {children}
    </div>
  )
}

export function Checking() {
  return (
    <div role="status" aria-live="polite">
      <Badge>
        <span className="tf-spinner text-lg text-primary" />
      </Badge>
      <h1 className="si-welcome">Checking your link…</h1>
    </div>
  )
}

export function BackToSignIn() {
  const go = useGo()
  return (
    <Press className="tf-btn tf-btn--ghost mx-auto mt-4.5 flex" label="Back to sign in" onClick={() => go({ to: '/signin' })}>
      <BackIcon />
      Back to sign in
    </Press>
  )
}

export function Finished({ title, children }: { title: string; children: ReactNode }) {
  const go = useGo()
  return (
    <>
      <Badge>
        <LockIcon />
      </Badge>
      <h1 className="si-welcome">{title}</h1>
      <p className="si-sub">{children}</p>
      <Press className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label="Go to sign in" onClick={() => go({ to: '/signin' })}>
        Go to sign in
        <ArrowIcon />
      </Press>
    </>
  )
}

export function ExpiredCard({
  state,
  renew,
  busy,
  again,
  alert,
}: {
  state: Extract<LinkState, { kind: 'expired' }>
  renew?: () => void
  busy: boolean
  again: string
  alert: ReturnType<typeof useFormAlert>
}) {
  const go = useGo()
  return (
    <>
      <Badge>
        <MailIcon />
      </Badge>
      <h1 className="si-welcome">This link has expired</h1>
      <p className="si-sub">It was already used, or its time ran out. Links work once.</p>
      <FormAlert alert={alert} title="Could not send a new link" margin={0} />
      {state.renewable && renew ? (
        <Press className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label="Email me a new invitation" busy={busy} onClick={renew}>
          {busy ? 'Sending…' : 'Email me a new invitation'}
        </Press>
      ) : (
        <Press className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label={again === '/forgot-password' ? 'Ask for a new reset link' : 'Back to sign in'} onClick={() => go({ to: again })}>
          {again === '/forgot-password' ? 'Ask for a new reset link' : 'Back to sign in'}
          <ArrowIcon />
        </Press>
      )}
      {again === '/forgot-password' || (state.renewable && renew) ? <BackToSignIn /> : null}
    </>
  )
}

export function Sent({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Badge>
        <MailIcon />
      </Badge>
      <h1 className="si-welcome">{title}</h1>
      <p className="si-sub" role="status">
        {children}
      </p>
      <BackToSignIn />
    </>
  )
}

function Meter({ password }: { password: string }) {
  const { level, label } = strengthOf(password)
  return (
    <div className="si-meter" data-level={level}>
      <div className="si-meter-bars" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p className="si-hint" id="si-meter-text">
        {label}
      </p>
    </div>
  )
}

function Username() {
  return <Input bare label="Username" className="sr-only" type="text" autoComplete="username" tabIndex={-1} readOnly value="" onChange={() => undefined} />
}

function Secret({ id, name, label, auto, placeholder, focus }: { id: string; name: string; label: string; auto: string; placeholder: string; focus?: boolean }) {
  const [shown, setShown] = useState(false)
  return (
    <Field label={label} id={id} name={name}>
      <div className="si-inp">
        <LockIcon />
        <Input field className={box} type={shown ? 'text' : 'password'} autoComplete={auto} required autoFocus={focus} placeholder={placeholder} />
        <IconButton size="icon" className="absolute right-1.5" label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} onClick={() => setShown((v) => !v)}>
          <EyeIcon off={shown} />
        </IconButton>
      </div>
    </Field>
  )
}

export function NewPasswordForm({
  title,
  lead,
  action,
  submit,
}: {
  title: string
  lead: string
  action: string
  submit: (password: string) => Promise<void>
}) {
  const form = useZodForm(newPasswordSchema, { password: '', confirm: '' })
  const alert = useFormAlert()
  const busy = form.formState.isSubmitting
  const typed = form.watch('password')

  const run = async (values: { password: string }) => {
    alert.clear()
    try {
      await submit(values.password)
    } catch (error) {
      alert.fail(sentence(error, 'That password could not be saved. Try another.'))
    }
  }

  return (
    <>
      <h1 className="si-welcome">{title}</h1>
      <p className="si-sub">{lead}</p>
      <Form form={form} onSubmit={(v) => void run(v).catch((e: unknown) => log.error('Link', e))} className="si-form" guard={false}>
        <Username />
        <Secret id="si-new" name="password" label="New password" auto="new-password" placeholder={`At least ${PASSWORD_MIN} characters`} focus />
        <Meter password={typed} />
        <Secret id="si-confirm" name="confirm" label="Confirm password" auto="new-password" placeholder="Type it again" />
        <FormAlert alert={alert} title="Could not save your password" margin={0} />
        <Press submit className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label={busy ? 'Saving…' : action} busy={busy}>
          {busy ? 'Saving…' : action}
          {busy ? null : <ArrowIcon />}
        </Press>
      </Form>
    </>
  )
}

export function RecoveryForm({ submit }: { submit: (current: string, password: string) => Promise<void> }) {
  const form = useZodForm(recoverySchema, { current: '', password: '', confirm: '' })
  const alert = useFormAlert()
  const busy = form.formState.isSubmitting
  const typed = form.watch('password')

  const run = async (values: { current: string; password: string }) => {
    alert.clear()
    try {
      await submit(values.current, values.password)
    } catch (error) {
      alert.fail(sentence(error, 'Your account could not be recovered. Check your password and try again.'))
    }
  }

  return (
    <>
      <h1 className="si-welcome">Recover your account</h1>
      <p className="si-sub">Enter your current password and choose a new one. Your lost second factors are removed.</p>
      <Form form={form} onSubmit={(v) => void run(v).catch((e: unknown) => log.error('Link', e))} className="si-form" guard={false}>
 <Username />
        <Secret id="si-current" name="current" label="Current password" auto="current-password" placeholder="Your current password" focus />
        <Secret id="si-new" name="password" label="New password" auto="new-password" placeholder={`At least ${PASSWORD_MIN} characters`} />
        <Meter password={typed} />
        <Secret id="si-confirm" name="confirm" label="Confirm password" auto="new-password" placeholder="Type it again" />
        <FormAlert alert={alert} title="Could not recover your account" margin={0} />
        <Press submit className="tf-btn tf-btn--primary tf-btn--lg mt-1 h-13 w-full text-base font-semibold" label={busy ? 'Saving…' : 'Recover account'} busy={busy}>
          {busy ? 'Saving…' : 'Recover account'}
          {busy ? null : <ArrowIcon />}
        </Press>
      </Form>
    </>
  )
}

