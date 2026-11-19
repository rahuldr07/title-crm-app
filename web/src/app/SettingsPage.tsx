import { Suspense, useEffect, useRef } from 'react'
import { lazyRouteComponent, Navigate, useParams, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { PageHead } from '@/shared/ui/PageHead'
import { SettingsLayout } from '@/shared/ui/SettingsLayout'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { NotFound } from './NotFound'
import { SECTIONS, companyTab, groupsOf, sectionOf, sectionsFor } from './settings'

const SCREENS: Record<string, ReturnType<typeof lazyRouteComponent>> = Object.fromEntries(SECTIONS.map((s) => [s.id, lazyRouteComponent(s.load)]))

const pending = (
  <Loading>
    <SkeletonLines lines={8} className="h-64" />
  </Loading>
)

export default function SettingsPage() {
  const { me } = useSession()
  const go = useGo()
  const { section: asked } = useParams({ strict: false })
  const search: Record<string, unknown> = useSearch({ strict: false })
  const who = whoOf(me)
  const shown = sectionsFor(who)
  const section = sectionOf(who, asked)
  const refused = asked !== undefined && asked !== section?.id && Object.hasOwn(SCREENS, asked)
  const old = asked === 'company' ? companyTab(search.tab) : undefined
  const heading = useRef<HTMLHeadingElement>(null)
  const picked = useRef(false)
  const at = refused ? undefined : section
  useTitlePart('tab', at?.label)
  useEffect(() => {
    if (!picked.current) return
    picked.current = false
    heading.current?.focus()
  }, [at?.id])

  if (old) return <Navigate to="/settings/$section" params={{ section: old }} search={typeof search.sub === 'string' ? { sub: search.sub } : {}} replace />
  const Refused = refused ? SCREENS[asked] : undefined
  if (Refused) return <Refused />
  if (!section) return <NotFound />
  if (section.id !== asked) return <Navigate to="/settings/$section" params={{ section: section.id }} replace />

  const Screen = SCREENS[section.id]
  if (!Screen) return <NotFound />
  const body = (
    <>
      <div className="grid gap-1">
        <h2 ref={heading} tabIndex={-1} className="tf-heading tf-heading--sec">
          {section.label}
        </h2>
        <p className="m-0 max-w-[68ch] text-sm text-ink2">{section.sub}</p>
      </div>
      <ErrorBoundary key={section.id} what={section.label}>
        <Suspense fallback={pending}>
          <Screen />
        </Suspense>
      </ErrorBoundary>
    </>
  )
  return (
    <>
      <PageHead title="Settings" sub={shown.length > 1 ? 'Every rule the company runs on, in one place. Daily screens link here; nothing is set anywhere else.' : undefined} />
      {shown.length > 1 ? (
        <SettingsLayout
          groups={groupsOf(shown)}
          current={section.id}
          onPick={(id) => {
            picked.current = true
            go({ to: '/settings/$section', params: { section: id } })
          }}
        >
          {body}
        </SettingsLayout>
      ) : (
        <div className="grid gap-6">{body}</div>
      )}
    </>
  )
}
