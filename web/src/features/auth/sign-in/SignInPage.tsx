import { useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useGo } from '@/shared/hooks/useGo'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { COMPANY_NAME } from '@/data/brand'
import { can as capabilityOf, mayVisit, roleName } from '@/domain/auth/permissions'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { ADMIN_EMAIL } from '@/domain/auth/credentials'
import { signInOnSeed } from '@/domain/auth/seedSession'
import { personById } from '@/domain/people/roster'
import { BoltIcon, LockIcon, ReportIcon, SearchIcon, ShieldIcon, Street } from './SignInArt'
import { CodeStep, CompanyStep, FactorStep, PasswordStep, type Values } from './SignInSteps'
import { SignOutCard } from './SignOutCard'
import { Mark } from './Mark'
import type { Stage } from './signInFlow'

const FEATURES = [
  [SearchIcon, 'Title Searches', 'Accurate and reliable results'],
  [ReportIcon, 'Property Reports', 'Detailed, comprehensive, on time'],
  [BoltIcon, 'Electronic Ordering', 'Fast, secure, and easy'],
  [ShieldIcon, 'Quality Control', 'Built on accuracy and trust'],
] as const

const STEP_OF: Record<Stage['kind'], number> = { password: 1, company: 1, code: 2, factor: 2 }

function Hero() {
  return (
    <section className="si-hero" aria-label={`${COMPANY_NAME} at a glance`}>
      <div className="si-glow" aria-hidden="true" />
      <div className="si-hero-in">
        <Mark height={110} crop={260} />
        <p className="si-kicker">Title production, end to end</p>
        <h1 className="si-title">
          Trusted Title Solutions
          <br />
          <span className="si-title-accent">for a Smoother Tomorrow</span>
        </h1>
        <p className="si-lede">
          {COMPANY_NAME} provides comprehensive title search and property report services to help you move
          transactions forward with confidence.
        </p>
        <ul className="si-feats">
          {FEATURES.map(([Glyph, title, detail]) => (
            <li key={title}>
              <span className="si-tile">
                <Glyph />
              </span>
              <span>
                <b>{title}</b>
                <span>{detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="si-scene">
        <Street />
        <div className="si-slant" aria-hidden="true" />
        <div className="si-float" aria-hidden="true">
          <span className="si-float-dot" />
          <span>
            <b>On time, every order</b>
            <span>Every clock runs in ET for clients and IST for staff</span>
          </span>
        </div>
      </div>
    </section>
  )
}

function Steps({ stage }: { stage: Stage }) {
  if (stage.kind === 'password' || stage.kind === 'company') return null
  const at = STEP_OF[stage.kind]
  return (
    <ol className="si-steps" aria-label={`Step ${at} of 2`}>
      {['Password', 'Verify'].map((name, i) => (
        <li key={name} className={i + 1 < at ? 'done' : i + 1 === at ? 'now' : ''} aria-current={i + 1 === at ? 'step' : undefined}>
          <span className="si-step-dot" aria-hidden="true">
            {i + 1 < at ? '✓' : i + 1}
          </span>
          {name}
        </li>
      ))}
    </ol>
  )
}

export default function SignIn() {
  const { authState, serverAnswered, signInAs, refreshAccount } = useSession()
  useTitlePart('page', authState === 'anonymous' || authState === 'locked' ? 'Sign in' : 'Sign out')
  const { toast } = useUi()
  const navigate = useGo()
  const queryClient = useQueryClient()
  const next = useRouterState({ select: (s) => (s.location.search as { next?: string }).next })
  const [stage, setStage] = useState<Stage>({ kind: 'password' })
  const [values, setValues] = useState<Values | null>(null)

  const landing = (personId: string) => {
    const person = personById(personId)
    const wanted = next?.split('/').filter(Boolean)[0]
    if (next && wanted && mayVisit(person, wanted)) return next
    return capabilityOf(person, 'all') ? '/dash' : '/mywork'
  }

  const signedIn = async () => {
    await queryClient.resetQueries()
    await refreshAccount()
    navigate({ to: next ?? '/dash', replace: true })
  }

  const onSeed = async ({ email, password }: Values): Promise<string | null> => {
    if (!DEMO_IDENTITY) return 'This build signs in against the database. The sign-in service is not reachable.'
    const check = signInOnSeed(email, password)
    if (!check.ok) return check.error
    signInAs(check.person.id)
    toast(`Signed in as ${check.person.n} — ${roleName(check.person.r)}`)
    navigate({ to: landing(check.person.id), replace: true })
    return null
  }

  if (authState !== 'anonymous' && authState !== 'locked') return <SignOutCard />

  const back = () => setStage({ kind: 'password' })

  return (
    <div className="si">
      <Hero />
      <section className="si-side">
        <div className="si-card">
          <div className="si-card-mark">
            <Mark height={88} crop={220} />
          </div>
          <Steps stage={stage} />
          <div className="si-stage" key={stage.kind}>
            {stage.kind === 'password' ? (
              <PasswordStep
                company={COMPANY_NAME}
                onNoService={onSeed}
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
            Encrypted connection · your session ends after 30 minutes away
          </p>
        </div>
        {DEMO_IDENTITY && !serverAnswered ? (
          <p className="si-demo">
            Without the sign-in service, the password is asked for but not checked. Sign in with anyone’s
            address on the roster to arrive as them; <b className="mono">{ADMIN_EMAIL}</b> is the
            administrator.
          </p>
        ) : null}
      </section>
    </div>
  )
}
