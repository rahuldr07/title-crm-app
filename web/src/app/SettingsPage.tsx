import { lazy, Suspense, useEffect, useRef, type ComponentType } from 'react'
import { Navigate, useParams, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { Refusal } from '@/shared/ui/Banner'
import { roleName } from '@/domain/auth/permissions'
import { PageHead } from '@/shared/ui/PageHead'
import { SettingsHead, SettingsLayout } from '@/shared/ui/SettingsLayout'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { Card } from '@/shared/ui/Card'
import { NotFound } from './NotFound'
import { SECTIONS, companyTab, groupsOf, onPath, sectionOf, sectionsFor } from './settings'

const SCREENS: Record<string, ComponentType> = Object.fromEntries(SECTIONS.map((s) => [s.id, lazy(s.load as () => Promise<{ default: ComponentType }>)]))

const pending = (
  <Loading>
    <Card padded>
      <SkeletonLines lines={6} className="h-48" />
    </Card>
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
  const refused = asked !== undefined && asked !== section?.id && SECTIONS.filter(onPath(who)).some((s) => s.id === asked)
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
  const closed = refused ? SECTIONS.find((s) => s.id === asked) : undefined
  if (closed)
    return (
      <>
        <PageHead title="Settings" />
        <div className="grid gap-(--stack)">
          <SettingsHead title={closed.label} sub={closed.sub} />
          <Refusal cap={closed.lacks(who) ?? ''} what={`open ${closed.label}`} who={`The ${roleName(me.r)} role does not include it. Ask a company admin for access if you need it.`} />
        </div>
      </>
    )
  if (!section) return <NotFound />
  if (section.id !== asked) return <Navigate to="/settings/$section" params={{ section: section.id }} replace />

  const Screen = SCREENS[section.id]
  if (!Screen) return <NotFound />
  const body = (
    <>
      <SettingsHead ref={heading} title={section.label} sub={section.sub} />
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
        <div className="grid gap-(--stack)">{body}</div>
      )}
    </>
  )
}
