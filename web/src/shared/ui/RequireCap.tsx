import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Btn } from './Button'
import { Refusal } from './Banner'
import { PageHead } from './PageHead'
import { roleName } from '@/domain/auth/permissions'

export function RequireCap({ cap, children }: { cap: string; children: ReactNode }) {
  const { me, can } = useSession()
  const navigate = useGo()
  if (can(cap)) return <>{children}</>

  const home = can('all') ? 'dash' : 'mywork'
  return (
    <>
      <PageHead title="You do not have access to this" sub={`Signed in as ${me.n} — ${roleName(me.r)}.`} />
      <Refusal
        cap={cap}
        what="open this screen"
        who={`The ${roleName(me.r)} role does not have it. A company admin can change your role if you should be able to see it.`}
        back={
          <Btn size="sm" variant="outline" onClick={() => navigate({ to: `/${home}` })}>
            Back to where you were
          </Btn>
        }
      />
    </>
  )
}
