import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Btn } from './Button'
import { Refusal } from './Banner'
import { PageHead } from './PageHead'
import { roleName } from '@/domain/auth/permissions'

export function RequireCap({ cap, words, children }: { cap: string; words?: string; children: ReactNode }) {
  const { me, can } = useSession()
  const navigate = useGo()
  if (can(cap)) return <>{children}</>

  const home = can('all') ? 'dash' : 'mywork'
  return (
    <>
      <PageHead title={`Not open to the ${roleName(me.r)} role`} />
      <Refusal
        cap={cap}
        words={words}
        what="open this screen"
        who={`The ${roleName(me.r)} role does not include it. Ask a company admin for access if you need it.`}
        back={
          <Btn size="sm" variant="outline" onClick={() => navigate({ to: `/${home}` })}>
            Back to where you were
          </Btn>
        }
      />
    </>
  )
}
