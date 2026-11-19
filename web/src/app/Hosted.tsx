import type { ReactNode } from 'react'
import { lazyRouteComponent, useSearch } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { useGo } from '@/shared/hooks/useGo'
import { useDateFormat } from '@/shared/hooks/useDateFormat'
import { Seg } from '@/shared/ui/Seg'
import { Refusal } from '@/shared/ui/Banner'
import { PageHead } from '@/shared/ui/PageHead'
import { roleName } from '@/domain/auth/permissions'
import { NotFound } from './NotFound'
import { HOSTS, partOf, partsFor, refusedPart, type HostPath, type Part } from './parts'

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
    const who = whoOf(me)
    const shown = partsFor(host, who)
    const part = partOf(host, who, asked)
    const open = part ?? refusedPart(host, asked)
    const closed = part && part.key !== asked ? HOSTS[host].parts.find((p) => p.key === asked) : undefined
    if (closed)
      return (
        <>
          <PageHead title={HOSTS[host].label} />
          <Refusal cap={closed.cap(who)} what={`open ${closed.label}`} who={`The ${roleName(me.r)} role does not include it. Ask a company admin for access if you need it.`} />
        </>
      )
    if (!open) return <NotFound />
    const pick = (next: string) => go({ to: host, search: { part: next }, replace: true })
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
