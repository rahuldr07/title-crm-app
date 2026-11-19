import type { ReactNode } from 'react'
import { lazyRouteComponent, Navigate, useParams, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { useDateFormat } from '@/shared/hooks/useDateFormat'
import { Seg } from '@/shared/ui/Tabs'
import { NotFound } from './NotFound'
import { partOf, partsFor, refusedPart, type HostPath, type Part } from './parts'

const screens = new Map<Part, ReturnType<typeof lazyRouteComponent>>()

function screenOf(part: Part) {
  const known = screens.get(part)
  if (known) return known
  const made = lazyRouteComponent(part.load)
  screens.set(part, made)
  return made
}

export function hosted(host: HostPath): () => ReactNode {
  const settings = host === '/settings/$section'
  return function Hosted() {
    useDateFormat()
    const { me } = useSession()
    const go = useGo()
    const { part: asked } = useSearch({ strict: false })
    const { section } = useParams({ strict: false })
    const key = settings ? section : asked
    const who = whoOf(me)
    const shown = partsFor(host, who)
    const part = partOf(host, who, key)
    if (settings && part && part.key !== key) return <Navigate to="/settings/$section" params={{ section: part.key }} replace />
    const open = part ?? refusedPart(host, key)
    if (settings && !part && open?.key !== key) return <Navigate to="/settings/appearance" replace />
    if (!open) return <NotFound />
    const pick = (next: string) =>
      settings
        ? go({ to: '/settings/$section', params: { section: next }, replace: true })
        : go({ to: host, search: { part: next }, replace: true })
    const Screen = screenOf(open)
    return (
      <>
        {part && shown.length > 1 ? (
          <div className="mb-4">
            <Seg label="Section" value={part.key} onChange={pick} options={shown.map((p) => [p.key, p.label] as const)} />
          </div>
        ) : null}
        <Screen />
      </>
    )
  }
}
