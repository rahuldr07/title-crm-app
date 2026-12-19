import { lazy, useCallback, Suspense, useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { Navigate, useParams, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { Refusal } from '@/shared/ui/Banner'
import { roleName } from '@/domain/auth/permissions'
import { PageHead } from '@/shared/ui/PageHead'
import { SettingsHead, SettingsIndex, SettingsLayout } from '@/shared/ui/SettingsLayout'
import { SectionLevel } from '@/shared/ui/Card'
import { Anchor } from '@/shared/ui/Anchor'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { SkeletonPage } from '@/shared/ui/Skeleton'
import { NotFound } from './NotFound'
import { Icon } from './navIcons'
import { SECTIONS, companyTab, onPath, sectionLabel, sectionOf, sectionsFor, type Section } from './settings'
import { useVariant } from '@/shared/lib/appearance'
import { SECTION_ICON, findSections } from './settingsFind'

const SCREENS: Record<string, ComponentType> = Object.fromEntries(SECTIONS.map((s) => [s.id, lazy(s.load as () => Promise<{ default: ComponentType }>)]))

const pending = <SkeletonPage shape="section" />

const NARROW = '(max-width: 959.98px)'

function groupsOf(shown: readonly Section[]) {
  const groups: { label: string; items: { id: string; label: string; sub: string; icon: ReactNode }[] }[] = []
  for (const s of shown) {
    const item = { id: s.id, label: s.label, sub: s.sub, icon: <Icon name={SECTION_ICON[s.id] ?? 'file'} /> }
    const group = groups.find((g) => g.label === s.group)
    if (group) group.items.push(item)
    else groups.push({ label: s.group, items: [item] })
  }
  return groups
}

export default function SettingsPage() {
  const { me } = useSession()
  const go = useGo()
  const { section: asked } = useParams({ strict: false })
  const search: Record<string, unknown> = useSearch({ strict: false })
  const who = whoOf(me)
  const ui = useVariant()
  const shown = sectionsFor(who, ui)
  const section = sectionOf(who, asked, ui)
  const refused = asked !== undefined && asked !== section?.id && SECTIONS.filter(onPath(who)).some((s) => s.id === asked)
  const old = asked === 'company' ? companyTab(search.tab) : undefined
  const heading = useRef<HTMLHeadingElement>(null)
  const picked = useRef(false)
  const at = refused ? undefined : section
  const narrow = useMediaQuery(NARROW)
  const find = useCallback((q: string) => findSections(sectionsFor(whoOf(me), ui), q), [me, ui])
  const open = (id: string) => {
    picked.current = true
    go({ to: '/settings/$section', params: { section: id } })
  }
  useTitlePart('page', 'Settings')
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
        <div className="tf-set__body">
          <SettingsHead title={sectionLabel(closed, ui)} sub={closed.sub} />
          <Refusal cap={closed.lacks(who) ?? ''} what={`open ${sectionLabel(closed, ui)}`} who={`The ${roleName(me.r)} role does not include it. Ask a company admin for access if you need it.`} />
        </div>
      </>
    )
  if (!section) return <NotFound />
  if (asked === undefined && narrow && shown.length > 1)
    return (
      <>
        <PageHead title="Settings" />
        <SettingsIndex groups={groupsOf(shown)} onPick={open} find={find} />
      </>
    )
  if (section.id !== asked) return <Navigate to="/settings/$section" params={{ section: section.id }} replace />

  const Screen = SCREENS[section.id]
  if (!Screen) return <NotFound />
  const body = (
    <>
      <SettingsHead page ref={heading} title={section.label} sub={section.sub} />
      <SectionLevel value="h2">
        <ErrorBoundary key={section.id} what={section.label}>
          <Suspense fallback={pending}>
            <Screen />
          </Suspense>
        </ErrorBoundary>
      </SectionLevel>
    </>
  )
  return (
    <>
      {shown.length > 1 ? (
        <SettingsLayout
          groups={groupsOf(shown)}
          current={section.id}
          onPick={open}
          find={find}
          back={
            <Anchor href="/settings" go={() => go({ to: '/settings' })}>
              ‹ Settings
            </Anchor>
          }
        >
          {body}
        </SettingsLayout>
      ) : (
        <div className="tf-set__body">{body}</div>
      )}
    </>
  )
}
