import { useEffect, useId, useState, type ReactNode } from 'react'
import { keyGroups, secondsLeft, PERIOD } from '@/domain/auth/totp'
import { cn } from '@/shared/lib/cn'
import { wallNow } from '@/shared/lib/clock'
import { Anchor } from '@/shared/ui/Anchor'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Checkbox } from '@/shared/ui/Controls'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Field } from '@/shared/ui/Form'
import { Icon, type IconName } from '@/shared/ui/Icon'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { CodeBoxes } from '@/shared/ui/CodeBoxes'
import { copyCodes, saveCodes } from './codesOut'
import type { TwoStep } from './useTwoStep'

const APPS = 'Google Authenticator, Microsoft Authenticator, 1Password, Authy or any app that makes six-digit codes'

function Badge({ icon, tone = 'accent' }: { icon: IconName; tone?: 'accent' | 'success' | 'muted' }) {
  return (
    <span
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full',
        tone === 'accent' && 'bg-(--accent-soft) text-(--accent-text)',
        tone === 'success' && 'bg-(--success-soft) text-(--success-text)',
        tone === 'muted' && 'bg-(--surface2) text-(--ink2)',
      )}
    >
      <Icon name={icon} />
    </span>
  )
}

function Tile({ icon, tone, title, status, children, actions }: { icon: IconName; tone?: 'accent' | 'success' | 'muted'; title: string; status: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-card border-(length:--bw) border-(--border) bg-(--card) p-4">
      <div className="flex items-start gap-3">
        <Badge icon={icon} {...(tone ? { tone } : {})} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{title}</h3>
            {status}
          </div>
          <div className="mt-1 text-sm text-(--ink2)">{children}</div>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap gap-2">{actions}</div>
    </section>
  )
}

function Pips({ left }: { left: number }) {
  return (
    <span className="mt-2 flex gap-1" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < left ? (left <= 3 ? 'bg-(--warning-solid)' : 'bg-(--success-solid)') : 'bg-(--surface3)')} />
      ))}
    </span>
  )
}

function Ring() {
  const [left, setLeft] = useState(() => secondsLeft(wallNow().getTime()))
  useEffect(() => {
    const timer = window.setInterval(() => setLeft(secondsLeft(wallNow().getTime())), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const r = 9
  const around = 2 * Math.PI * r
  return (
    <span className="inline-flex items-center gap-2 text-sm text-(--ink2)">
      <svg viewBox="0 0 24 24" className="size-6 -rotate-90" aria-hidden="true">
        <circle cx="12" cy="12" r={r} fill="none" stroke="var(--surface3)" strokeWidth="3" />
        <circle cx="12" cy="12" r={r} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeDasharray={around} strokeDashoffset={around * (1 - left / PERIOD)} />
      </svg>
      <span>The code in your app changes every {PERIOD} seconds; type the one showing now.</span>
    </span>
  )
}

function Track({ now }: { now: 0 | 1 | 2 }) {
  const steps = ['Scan the code', 'Enter a code', 'Save recovery codes']
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Setup steps">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === now ? 'step' : undefined} className="flex items-center gap-2 text-sm">
          <span
            className={cn(
              'grid size-6 place-items-center rounded-full text-xs font-semibold',
              i < now && 'bg-(--success-solid) text-(--card)',
              i === now && 'bg-(--primary) text-(--primary-foreground)',
              i > now && 'bg-(--surface2) text-(--ink2)',
            )}
          >
            {i < now ? <Icon name="check" size={14} /> : i + 1}
          </span>
          <span className={cn(i === now ? 'font-semibold' : 'text-(--ink2)')}>{s}</span>
          {i < steps.length - 1 ? <span aria-hidden="true" className="hidden h-px w-8 bg-(--border) sm:block" /> : null}
        </li>
      ))}
    </ol>
  )
}

function Setup({ t }: { t: TwoStep }) {
  const [code, setCode] = useState('')
  const hint = useId()
  const pairing = t.pairing
  if (!pairing) return null
  const submit = (value: string) =>
    void t.confirm(value).then((ok) => {
      if (!ok) setCode('')
    })
  return (
    <div className="flex flex-col gap-5">
      <Track now={code ? 1 : 0} />
      {t.moving ? (
        <Banner tone="info" title="Your current phone keeps working until you finish">
          Scan this with the new phone. Once you enter a code from it, the old phone stops giving codes that work.
        </Banner>
      ) : null}
      <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-3">
          <div className="rounded-card border-(length:--bw) border-(--border) bg-white p-3">
            <img src={pairing.qr} alt="QR code to scan with your authenticator app" width={196} height={196} className="block size-49" />
          </div>
          <Anchor href={pairing.uri} className="tf-btn tf-btn--outline tf-btn--sm">
            <Icon name="external" size={16} />
            Open in an app on this device
          </Anchor>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <h3 className="font-semibold">1. Scan with your phone</h3>
            <p className="mt-1 text-sm text-(--ink2)">Open {APPS}, add an account, and point the camera at the square.</p>
          </div>
          <div className="rounded-ctl bg-(--surface2) p-3">
            <p className="text-sm text-(--ink2)">Cannot scan? Type this key into the app instead.</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <code className="font-(family-name:--font-mono) text-base font-semibold tracking-wider break-all">{keyGroups(pairing.secret)}</code>
              <CopyButton value={pairing.secret} what="setup key" />
            </div>
            <p className="mt-1 text-xs text-(--ink2)">Account: {t.who} · Time based · 6 digits</p>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="font-semibold">2. Enter the six-digit code it shows</h3>
            <CodeBoxes value={code} onChange={setCode} onDone={submit} disabled={t.busy === 'confirm'} invalid={!!t.fault} describedBy={hint} />
            <span id={hint}>
              <Ring />
            </span>
            {t.fault ? (
              <div role="alert">
                <Banner tone="danger" margin="0">
                  {t.fault}
                </Banner>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Btn busy={t.busy === 'confirm'} disabled={code.length !== 6} why="Enter all six digits first." onClick={() => submit(code)}>
                {t.moving ? 'Move to this phone' : 'Turn on two-step sign-in'}
              </Btn>
              <Btn variant="ghost" onClick={t.cancel} disabled={t.busy !== null} why="Wait for the check to finish.">
                Cancel
              </Btn>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Codes({ t }: { t: TwoStep }) {
  const { toast } = useUi()
  const [kept, setKept] = useState(false)
  const codes = t.codes ?? []
  return (
    <div className="flex flex-col gap-5">
      {t.fresh ? <Track now={2} /> : null}
      {t.fresh ? (
        <Banner tone="success" title="Two-step sign-in is on">
          From now on, signing in asks for a code from your phone after your password.
        </Banner>
      ) : null}
      <div>
        <h3 className="font-semibold">Save your recovery codes</h3>
        <p className="mt-1 text-sm text-(--ink2)">If you lose your phone, each code signs you in once. This is the only time they are shown{t.fresh ? '' : ', and your older codes no longer work'}.</p>
      </div>
      <ol className="grid grid-cols-1 gap-2 rounded-card border-(length:--bw) border-dashed border-(--border) bg-(--surface2) p-4 min-[420px]:grid-cols-2" aria-label="Recovery codes">
        {codes.map((c, i) => (
          <li key={c} className="flex items-center gap-3 rounded-ctl bg-(--card) px-3 py-2">
            <span className="w-5 text-right text-xs text-(--ink2)">{i + 1}</span>
            <code className="font-(family-name:--font-mono) font-semibold tracking-wider">{c}</code>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Btn variant="outline" onClick={() => saveCodes(codes, t.who)}>
          <Icon name="download" size={16} />
          Download as text
        </Btn>
        <Btn variant="outline" onClick={() => copyCodes(codes, toast)}>
          <Icon name="copy" size={16} />
          Copy all
        </Btn>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t-(length:--bw) border-(--border) pt-4">
        <Field layout="wrap" className="flex cursor-pointer items-center gap-3" label="I saved these codes somewhere safe">
          <Checkbox field checked={kept} onChange={(e) => setKept(e.target.checked)} />
        </Field>
        <Btn disabled={!kept} why="Tick the box once the codes are saved." onClick={t.finish}>
          Done
        </Btn>
      </div>
    </div>
  )
}

function Overview({ t }: { t: TwoStep }) {
  const ask = useConfirm()
  const f = t.factors
  if (!f) return null
  const on = f.authenticator
  const left = f.recovery_codes_left
  const anyFactor = on || f.passkeys.length > 0
  const turnOff = () =>
    ask({
      intent: 'loss',
      title: 'Turn off the authenticator app?',
      body: t.lastFactor ? 'Signing in goes back to your password alone, and your recovery codes stop working too.' : 'Your passkeys still protect sign-in. Codes from the authenticator app stop working.',
      confirm: 'Turn it off',
      cancel: 'Keep it on',
      onConfirm: t.remove,
    })
  return (
    <div className="flex flex-col gap-4">
      {!on ? (
        <ol className="grid gap-3 sm:grid-cols-3" aria-label="How it works">
          {(
            [
              ['phone', 'Get an app', 'Any authenticator app on your phone works.'],
              ['eye', 'Scan one code', 'It links the app to your Title CRM account.'],
              ['lock', 'Sign in safely', 'A stolen password is no longer enough to get in.'],
            ] as const
          ).map(([icon, title, text], i) => (
            <li key={title} className="flex gap-3 rounded-ctl bg-(--surface2) p-3">
              <Badge icon={icon} tone="muted" />
              <div>
                <p className="font-semibold">
                  {i + 1}. {title}
                </p>
                <p className="text-sm text-(--ink2)">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <Tile
          icon="phone"
          tone={on ? 'success' : 'accent'}
          title="Authenticator app"
          status={<Chip kind={on ? 'v' : 'n'}>{on ? 'On' : 'Not set up'}</Chip>}
          actions={
            on ? (
              <>
                <Btn variant="outline" size="sm" busy={t.busy === 'start'} onClick={t.start}>
                  <Icon name="swap" size={16} />
                  Move to a new phone
                </Btn>
                <Btn variant="destructive" size="sm" onClick={turnOff}>
                  Turn off
                </Btn>
              </>
            ) : (
              <Btn busy={t.busy === 'start'} onClick={t.start}>
                Set up authenticator
              </Btn>
            )
          }
        >
          {on ? 'Sign-in asks for a six-digit code from your phone after your password.' : 'Add a second step to sign-in with a code from your phone.'}
        </Tile>
        <Tile
          icon="note"
          {...(left > 0 && left <= 3 ? {} : { tone: 'muted' as const })}
          title="Recovery codes"
          status={left > 0 ? <Chip kind={left <= 3 ? 'r' : 'v'}>{left} of 10 left</Chip> : <Chip kind="n">None</Chip>}
          actions={
            anyFactor ? (
              <Btn variant="outline" size="sm" busy={t.busy === 'codes'} onClick={t.renew}>
                <Icon name="repeat" size={16} />
                {left > 0 ? 'Make new codes' : 'Make codes'}
              </Btn>
            ) : (
              <span className="text-sm text-(--ink2)">Made for you once the app is set up.</span>
            )
          }
        >
          {left > 0 ? (left <= 3 ? 'You are running low. Make a new set before you lose your phone.' : 'One-time codes for when your phone is not with you.') : 'One-time codes for when your phone is not with you.'}
          {left > 0 ? <Pips left={left} /> : null}
        </Tile>
      </div>
      {f.passkeys.length > 0 ? (
        <p className="flex items-center gap-2 text-sm text-(--ink2)">
          <Icon name="lock" size={16} />
          {f.passkeys.length === 1 ? '1 passkey also' : `${f.passkeys.length} passkeys also`} protect this account.
        </p>
      ) : null}
      {t.fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0">
            {t.fault}
          </Banner>
        </div>
      ) : null}
    </div>
  )
}

export function TwoStepCard({ t }: { t: TwoStep }) {
  const on = t.factors?.authenticator ?? false
  return (
    <Card>
      <div className="flex flex-col gap-5 p-(--card-pad)">
        <div className="flex items-start gap-4">
          <Badge icon="shield" tone={on ? 'success' : 'accent'} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="tf-heading">Two-step sign-in</h3>
              {t.factors ? <Chip kind={on ? 'v' : 'n'}>{on ? 'On' : 'Off'}</Chip> : null}
              <Chip plain>Optional</Chip>
              {t.demo ? <Chip plain>Demo, nothing is saved</Chip> : null}
            </div>
            <p className="mt-1 text-sm text-(--ink2)">
              {on
                ? 'You sign in with your password and a code from your phone. You can turn this off at any time.'
                : 'You sign in with just your password. Turn this on if you want a code from your phone as well, so a stolen password is not enough.'}
            </p>
          </div>
        </div>
        {t.loading ? (
          <SkeletonLines lines={4} />
        ) : t.failed ? (
          <Banner tone="danger" margin="0">
            {t.failed}
          </Banner>
        ) : t.stage === 'setup' ? (
          <Setup t={t} />
        ) : t.stage === 'codes' ? (
          <Codes t={t} />
        ) : (
          <Overview t={t} />
        )}
      </div>
    </Card>
  )
}
