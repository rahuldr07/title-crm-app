import { useRules } from '@/domain/assignment/RulesProvider'
import { useServerCapacity, useServerExceptions } from '@/domain/assignment/useAssignmentServer'
import { useServerNobody } from '@/domain/assignment/useServerNobody'
import { useSession } from '@/domain/auth/SessionProvider'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { ServerExceptions } from './server/ServerExceptions'
import { ExceptionsTab } from './tabs/ExceptionsTab'

function SeedPlace() {
  return <ExceptionsTab board={useRules().board} />
}

function ServerPlace() {
  const exceptions = useServerExceptions()
  const capacity = useServerCapacity()
  const nobody = useServerNobody()
  if (exceptions.isPending) return <Note>Loading exceptions.</Note>
  if (exceptions.isError || !exceptions.data) {
    return (
      <Card>
        <Empty icon="⚑">The exceptions could not be read. Reload to try again.</Empty>
      </Card>
    )
  }
  return <ServerExceptions data={exceptions.data} people={capacity.data?.people ?? []} now={nobody.data?.now} />
}

export function TeamPlace() {
  return useSession().authority === 'server' ? <ServerPlace /> : <SeedPlace />
}
