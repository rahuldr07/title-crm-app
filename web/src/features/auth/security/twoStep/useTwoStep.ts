import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { confirmAuthenticator, fetchFactors, makeRecoveryCodes, removeAuthenticator, startAuthenticator, type Factors } from '@/domain/auth/twoStep.api'
import { svgDataUrl } from '@/domain/auth/totp'
import { needsStepUp } from '@/domain/people/stepUp'
import { useStepUp } from '@/shared/editors/StepUp'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import type { Backend } from './backend'
import { demoBackend } from './demo'

type Stage = 'idle' | 'setup' | 'codes'

type Busy = 'start' | 'confirm' | 'remove' | 'codes' | null

interface Pairing {
  secret: string
  uri: string
  qr: string
}

export interface TwoStep {
  demo: boolean
  who: string
  factors: Factors | undefined
  loading: boolean
  failed: string | null
  stage: Stage
  moving: boolean
  pairing: Pairing | null
  codes: string[] | null
  fresh: boolean
  busy: Busy
  fault: string | null
  start: () => void
  confirm: (code: string) => Promise<boolean>
  cancel: () => void
  remove: () => Promise<void>
  renew: () => void
  finish: () => void
  lastFactor: boolean
}

const said = (e: unknown) => (e instanceof Error && e.message ? e.message : 'That did not work. Try again.')

const demoStore = demoBackend()

export function useTwoStep(): TwoStep {
  const { account } = useSession()
  const queryClient = useQueryClient()
  const { toast } = useUi()
  const stepUp = useStepUp()
  const demo = account === null
  const backend: Backend = useMemo(
    () =>
      demo
        ? demoStore
        : {
            factors: fetchFactors,
            start: () => stepUp.guard('Setting up an authenticator app changes how you sign in.', startAuthenticator, 'Continue'),
            confirm: (code) => stepUp.guard('Turning on the new authenticator app.', () => confirmAuthenticator(code), 'Continue'),
            remove: () => stepUp.guard('Turning off the authenticator app.', removeAuthenticator, 'Turn it off'),
            codes: () => stepUp.guard('New recovery codes cancel the old ones.', makeRecoveryCodes, 'Make codes'),
          },
    [demo, stepUp],
  )
  const key = ['auth', 'second-factors', account?.account_id ?? 'demo']
  const query = useQuery({ queryKey: key, queryFn: backend.factors, retry: false })
  const [stage, setStage] = useState<Stage>('idle')
  const [pairing, setPairing] = useState<Pairing | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [fresh, setFresh] = useState(false)
  const [moving, setMoving] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [fault, setFault] = useState<string | null>(null)
  const factors = query.data

  const act = async <T,>(what: Exclude<Busy, null>, work: () => Promise<T>): Promise<T | null> => {
    setBusy(what)
    setFault(null)
    try {
      return await work()
    } catch (e) {
      if (!needsStepUp(e)) setFault(said(e))
      return null
    } finally {
      setBusy(null)
    }
  }

  const stored = (next: Factors) => queryClient.setQueryData(key, next)

  const start = () =>
    void act('start', backend.start).then((setup) => {
      if (!setup) return
      setMoving(factors?.authenticator ?? false)
      setPairing({ secret: setup.secret, uri: setup.uri, qr: svgDataUrl(setup.qr_svg) })
      setStage('setup')
    })

  const confirm = async (code: string) => {
    const next = await act('confirm', () => backend.confirm(code))
    if (!next) return false
    stored(next)
    setPairing(null)
    if (next.recovery_codes_left > 0) {
      setStage('idle')
      toast({ title: moving ? 'Authenticator moved' : 'Two-step sign-in is on', text: moving ? 'Your old phone no longer gives working codes.' : 'You will be asked for a code when you sign in.' })
      return true
    }
    const made = await act('codes', backend.codes)
    setFresh(true)
    setCodes(made)
    setStage(made ? 'codes' : 'idle')
    stored({ ...next, recovery_codes_left: made?.length ?? 0 })
    return true
  }

  const renew = () =>
    void act('codes', backend.codes).then((made) => {
      if (!made) return
      setFresh(false)
      setCodes(made)
      setStage('codes')
      if (factors) stored({ ...factors, recovery_codes_left: made.length })
    })

  const remove = async () => {
    setBusy('remove')
    try {
      stored(await backend.remove())
      toast({ title: 'Authenticator turned off', text: 'Sign-in no longer asks for a code from your phone.' })
    } catch (e) {
      throw new Refusal(needsStepUp(e) ? 'Confirm it is you to turn the authenticator off.' : said(e))
    } finally {
      setBusy(null)
    }
  }

  return {
    demo,
    who: account?.email ?? 'Demo account',
    factors,
    loading: query.isPending,
    failed: query.isError ? said(query.error) : null,
    stage,
    moving,
    pairing,
    codes,
    fresh,
    busy,
    fault,
    start,
    confirm,
    cancel: () => {
      setPairing(null)
      setFault(null)
      setStage('idle')
    },
    remove,
    renew,
    finish: () => {
      setCodes(null)
      setFresh(false)
      setStage('idle')
    },
    lastFactor: !!factors && factors.authenticator && factors.passkeys.length === 0,
  }
}
