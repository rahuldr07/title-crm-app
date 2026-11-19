import type { ReactNode } from 'react'
import { lazyRouteComponent, useParams, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { useDateFormat } from '@/shared/hooks/useDateFormat'
import { Seg } from '@/shared/ui/Tabs'
import { NotFound } from './NotFound'
import { partOf, partsFor, type HostPath, type Part } from './parts'

const screens = new Map<Part, ReturnType<typeof lazyRouteComponent>>()

function screenOf(part: Part) {
  const known = screens.get(part)
  if (known) return known
  const made = lazyRouteComponent(part.load)
  screens.set(part, made)
  return made
}

export function hosted(host: HostPath): () => ReactNode {
  return function Hosted() {
    useDateFormat()
    const { me } = useSession()
    const go = useGo()
    const { part: asked } = useSearch({ strict: false })
    const { section } = useParams({ strict: false })
    const who = whoOf(me)
    const shown = partsFor(host, who)
    const part = partOf(host, who, host === '/settings/$section' ? section : asked)
    if (!part) return <NotFound />
    const pick = (key: string) =>
      host === '/settings/$section'
        ? go({ to: '/settings/$section', params: { section: key }, replace: true })
        : go({ to: host, search: { part: key }, replace: true })
    const Screen = screenOf(part)
    return (
      <>
        {shown.length > 1 ? <Seg label="Section" value={part.key} onChange={pick} options={shown.map((p) => [p.key, p.label] as const)} /> : null}
        <Screen />
      </>
    )
  }
}
