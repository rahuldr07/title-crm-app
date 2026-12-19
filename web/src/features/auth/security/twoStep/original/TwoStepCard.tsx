import { useState } from 'react'
import { keyGroups } from '@/domain/auth/totp'
import { Anchor } from '@/shared/ui/Anchor'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Checkbox } from '@/shared/ui/Controls'
import { CopyButton } from '@/shared/ui/CopyButton'
import { DetailList } from '@/shared/ui/DetailList'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { SkeletonLines } from '@/shared/ui/Skeleton'
import { Steps, type StepState } from '@/shared/ui/Steps'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { copyCodes, saveCodes } from '@/features/auth/security/twoStep/codesOut'
import type { TwoStep } from '@/features/auth/security/twoStep/useTwoStep'

function Setup({ t }: { t: TwoStep }) {
  const [code, setCode] = useState('')
  const pairing = t.pairing
  if (!pairing) return null
  const submit = () =>
    void t.confirm(code.trim()).then((ok) => {
      if (!ok) setCode('')
    })
  const state = (i: number): StepState => (i === 0 ? 'done' : i === 1 ? 'now' : 'todo')
  return (
    <Steps
      label="Set up an authenticator app"
      steps={[
        {
          id: 'scan',
          state: state(0),
          keep: true,
          title: 'Scan the code',
          text: 'Open your authenticator app, add an account and scan this code, or type the key.',
          body: (
            <div className="flex flex-wrap items-start gap-5">
              <img src={pairing.qr} alt="QR code to scan with your authenticator app" width={168} height={168} className="block size-42 bg-white p-2" />
              <div className="min-w-64 flex-1">
              <DetailList
                gap={16}
                rows={[
                  [
                    'Key',
                    <span key="k" className="inline-flex items-center gap-1">
                      <code className="font-(family-name:--font-mono)">{keyGroups(pairing.secret)}</code>
                      <CopyButton value={pairing.secret} what="setup key" />
                    </span>,
                  ],
                  ['Account', t.who],
                  ['Type', 'Time based, 6 digits'],
                  [
                    'On this device',
                    <Anchor key="a" href={pairing.uri} className="tf-btn tf-btn--link">
                      Open in authenticator app
                    </Anchor>,
                  ],
                ]}
              />
              </div>
            </div>
          ),
        },
        {
          id: 'code',
          state: state(1),
          title: 'Enter the code',
          text: t.moving ? 'Use the new phone. The old one stops working once this is done.' : 'Type the six-digit code the app shows now.',
          body: (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
            >
              {t.fault ? (
                <div role="alert">
                  <Banner tone="danger" margin="0 0 12px">
                    {t.fault}
                  </Banner>
                </div>
              ) : null}
              <Fields>
                <Field label="Code from the app">
                  <Input field label="Code from the app" mono inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                </Field>
              </Fields>
              <FormActions>
                <Btn variant="outline" onClick={t.cancel} disabled={t.busy !== null} why="Wait for the check to finish.">
                  Cancel
                </Btn>
                <Btn submit busy={t.busy === 'confirm'} disabled={code.length !== 6} why="Enter all six digits.">
                  Confirm
                </Btn>
              </FormActions>
            </form>
          ),
        },
        { id: 'codes', state: state(2), title: 'Save recovery codes', text: 'Shown once the app is confirmed.' },
      ]}
    />
  )
}

function Codes({ t }: { t: TwoStep }) {
  const { toast } = useUi()
  const [kept, setKept] = useState(false)
  const codes = t.codes ?? []
  return (
    <>
      {t.fresh ? (
        <Banner tone="success" margin="0 0 12px">
          Two-step sign-in is on.
        </Banner>
      ) : null}
      <Note size="body" margin={0}>
        Recovery codes. Each one signs you in once without your phone. They are shown only now{t.fresh ? '' : ' and replace your older codes'}.
      </Note>
      <ol className="my-3 grid grid-cols-2 gap-x-6 gap-y-1 font-(family-name:--font-mono)" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      <FormActions>
        <Btn variant="outline" size="sm" onClick={() => saveCodes(codes, t.who)}>
          Download
        </Btn>
        <Btn variant="outline" size="sm" onClick={() => copyCodes(codes, toast)}>
          Copy
        </Btn>
      </FormActions>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Field layout="wrap" className="flex cursor-pointer items-center gap-3" label="I saved these codes">
          <Checkbox field checked={kept} onChange={(e) => setKept(e.target.checked)} />
        </Field>
        <Btn size="sm" disabled={!kept} why="Tick the box once the codes are saved." onClick={t.finish}>
          Done
        </Btn>
      </div>
    </>
  )
}

export function OriginalTwoStepCard({ t }: { t: TwoStep }) {
  const ask = useConfirm()
  const f = t.factors
  const on = f?.authenticator ?? false
  const left = f?.recovery_codes_left ?? 0
  const idle = t.stage === 'idle' && !!f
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
    <Card>
      <CardHead
        title="Two-step sign-in"
        actions={
          idle ? (
            on ? (
              <>
                <Btn size="sm" variant="outline" busy={t.busy === 'start'} onClick={t.start}>
                  Move to new phone
                </Btn>
                <Btn size="sm" variant="destructive" onClick={turnOff}>
                  Turn off
                </Btn>
              </>
            ) : (
              <Btn size="sm" busy={t.busy === 'start'} onClick={t.start}>
                Set up
              </Btn>
            )
          ) : undefined
        }
      />
      <CardBody>
        {t.demo ? (
          <Note margin="0 0 12px">Demo session: nothing here is saved. Scan with a real app to try it.</Note>
        ) : null}
        {t.loading ? (
          <SkeletonLines lines={3} />
        ) : t.failed ? (
          <Banner tone="danger" margin="0">
            {t.failed}
          </Banner>
        ) : t.stage === 'setup' ? (
          <Setup t={t} />
        ) : t.stage === 'codes' ? (
          <Codes t={t} />
        ) : (
          <>
            <DetailList
              rows={[
                ['Authenticator app', <Chip key="a" kind={on ? 'v' : 'n'}>{on ? 'On' : 'Off'}</Chip>],
                [
                  'Recovery codes',
                  <span key="r" className="inline-flex flex-wrap items-center gap-3">
                    {left > 0 ? `${left} of 10 left` : 'None'}
                    <Btn size="sm" variant="outline" busy={t.busy === 'codes'} disabled={!on && !f?.passkeys.length} why="Set up the authenticator app first." onClick={t.renew}>
                      {left > 0 ? 'Make new codes' : 'Make codes'}
                    </Btn>
                  </span>,
                ],
                ...(f?.passkeys.length ? ([['Passkeys', String(f.passkeys.length)]] as [string, string][]) : []),
              ]}
            />
            {t.fault ? (
              <div role="alert">
                <Banner tone="danger" margin="12px 0 0">
                  {t.fault}
                </Banner>
              </div>
            ) : null}
            <Note top={12} margin={0}>
              {on ? 'Optional. Sign-in asks for a code from your authenticator app after the password. You can turn it off at any time.' : 'Optional. You sign in with just your password. Set up an authenticator app if you want a code as well.'}
            </Note>
          </>
        )}
      </CardBody>
    </Card>
  )
}
