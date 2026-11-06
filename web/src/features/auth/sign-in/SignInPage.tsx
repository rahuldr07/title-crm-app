import { useEffect, useRef, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useGo } from '@/shared/hooks/useGo'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { useSession } from '@/domain/auth/SessionProvider'
import { COMPANY_NAME } from '@/data/brand'
import { can as capabilityOf, mayVisit } from '@/domain/auth/permissions'
import { fetchAccount } from '@/domain/auth/auth.api'
import { capabilitiesFor, landingFor } from '@/domain/auth/serverCaps'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { ADMIN_EMAIL } from '@/domain/auth/credentials'
import { signInOnSeed } from '@/domain/auth/seedSession'
import { personById } from '@/domain/people/roster'
import { LockIcon } from './SignInArt'
import { CodeStep, CompanyStep, FactorStep, PasswordStep, type Values } from './SignInSteps'
import { SignOutCard } from './SignOutCard'
import { Mark } from './Mark'
import type { Stage } from './signInFlow'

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
  const { authState, serverAnswered, signInAs } = useSession()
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
    if (stage.kind !== 'code') heading.current?.querySelector<HTMLElement>('h2')?.focus()
  }, [stage.kind])

  const landing = (personId: string) => {
    const person = personById(personId)
    const wanted = next?.split('/').filter(Boolean)[0]
    if (next && wanted && mayVisit(person, wanted)) return next
    return capabilityOf(person, 'all') ? '/dash' : '/mywork'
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
    <div className="si">
      <section className="si-side">
        <div className="si-card">
          <div className="si-card-mark">
            <Mark />
          </div>
          <Steps stage={stage} />
          <div className="si-stage" key={stage.kind} ref={heading}>
            {stage.kind === 'password' ? (
              <PasswordStep
                company={COMPANY_NAME}
                notice={stage.notice}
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
            {stage.kind === 'code' ? <CodeStep email={stage.email} onBack={back} onSignedIn={signedIn} /> : null}
            {stage.kind === 'factor' ? <FactorStep onBack={back} /> : null}
          </div>
          <p className="si-foot">
            <LockIcon size={16} />
            {DEMO_IDENTITY && !serverAnswered ? 'Encrypted connection · on this demo a session never locks' : 'Encrypted connection · your session ends after 30 minutes away'}
          </p>
        </div>
        {DEMO_IDENTITY && !serverAnswered ? (
          <p className="si-demo">
            Without the sign-in service, the password is asked for but not checked. Sign in with anyone’s
            address on the roster to arrive as them; <b className="font-mono">{ADMIN_EMAIL}</b> is the
            administrator.
          </p>
        ) : null}
      </section>
    </div>
  )
}
