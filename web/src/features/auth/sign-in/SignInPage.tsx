import { useEffect, useRef, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useGo } from '@/shared/hooks/useGo'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit } from '@/domain/auth/permissions'
import { homeOf, whoOf } from '@/domain/auth/menu'
import { fetchAccount } from '@/domain/auth/auth.api'
import { capabilitiesFor, landingFor } from '@/domain/auth/serverCaps'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { signInOnSeed } from '@/domain/auth/seedSession'
import { personById } from '@/domain/people/roster'
import { CodeStep, CompanyStep, FactorStep, PasswordStep, type Values } from './SignInSteps'
import { SignOutCard } from './SignOutCard'
import { AuthFrame } from './AuthFrame'
import type { Stage } from './signInFlow'

const SESSION_LINE = 'Encrypted connection · locks after 30 minutes away'

const STEP_OF: Record<Stage['kind'], number> = { password: 1, company: 1, code: 2, factor: 2 }

function Steps({ stage }: { stage: Stage }) {
  if (stage.kind === 'password' || stage.kind === 'company') return null
  const at = STEP_OF[stage.kind]
  return (
    <ol className="si-steps" aria-label={`Step ${at} of 2`}>
      {['Password', 'Verify'].map((name, i) => (
        <li key={name} className={i + 1 < at ? 'is-done' : i + 1 === at ? 'is-now' : undefined} aria-current={i + 1 === at ? 'step' : undefined}>
          <span className="si-step-dot" aria-hidden="true">
            {i + 1 < at ? (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : (
              i + 1
            )}
          </span>
          {name}
        </li>
      ))}
    </ol>
  )
}

export default function SignIn() {
  const { authState, serverAnswered, signInAs, returning, notYou } = useSession()
  useTitlePart('page', authState === 'anonymous' || authState === 'locked' ? 'Sign in' : 'Sign out')
  const navigate = useGo()
  const queryClient = useQueryClient()
  const next = useRouterState({ select: (s) => (s.location.search as { next?: string }).next })
  const [stage, setStage] = useState<Stage>({ kind: 'password' })
  const [values, setValues] = useState<Values | null>(null)
  const heading = useRef<HTMLDivElement>(null)
  const was = useRef(stage.kind)

  useEffect(() => {
    if (was.current === stage.kind) return
    was.current = stage.kind
    if (stage.kind !== 'code') heading.current?.querySelector<HTMLElement>('h1')?.focus()
  }, [stage.kind])

  const landing = (personId: string) => {
    const person = personById(personId)
    const wanted = next?.split('/').filter(Boolean)[0]
    if (next && wanted && mayVisit(person, wanted)) return next
    return homeOf(whoOf(person))
  }

  const signedIn = async () => {
    await queryClient.resetQueries({ predicate: (q) => q.queryKey[0] !== 'account' })
    const account = await queryClient.fetchQuery({ queryKey: ['account'], queryFn: fetchAccount, staleTime: 0 })
    navigate({ to: landingFor(capabilitiesFor(account.capabilities), next), replace: true })
  }

  const onSeed = async ({ email, password }: Values): Promise<string | null> => {
    if (!DEMO_IDENTITY) return 'This build signs in against the database. The sign-in service is not reachable.'
    const check = signInOnSeed(email, password)
    if (!check.ok) return check.error
    signInAs(check.person.id)
    navigate({ to: landing(check.person.id), replace: true })
    return null
  }

  if (authState !== 'anonymous' && authState !== 'locked') return <SignOutCard />

  const back = (notice?: string) => setStage(notice ? { kind: 'password', notice } : { kind: 'password' })

  return (
    <AuthFrame foot={stage.kind === 'password' && !returning ? "First day? Your admin's invite email has your link." : SESSION_LINE}>
      <Steps stage={stage} />
      <div className="si-stage" key={stage.kind} ref={heading}>
        {stage.kind === 'password' ? (
          <PasswordStep
            notice={stage.notice}
            returning={returning}
            onNotYou={notYou}
            onNoService={onSeed}
            serverAnswered={serverAnswered}
            onSignedIn={signedIn}
            onStage={(to, typed) => {
              setValues(typed)
              setStage(to)
            }}
          />
        ) : null}
        {stage.kind === 'company' && values ? (
          <CompanyStep companies={stage.companies} values={values} onBack={back} onStage={setStage} onSignedIn={signedIn} />
        ) : null}
        {stage.kind === 'code' ? <CodeStep email={stage.email} onBack={back} onStage={setStage} onSignedIn={signedIn} /> : null}
        {stage.kind === 'factor' ? <FactorStep enrol={!!stage.enrol} onBack={back} /> : null}
      </div>
      {DEMO_IDENTITY && !serverAnswered ? <p className="si-demo">Demo build: any password works, and any staff email signs in as that person.</p> : null}
    </AuthFrame>
  )
}
