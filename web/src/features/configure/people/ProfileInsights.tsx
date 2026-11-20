import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { SeedInsights } from './SeedInsights'
import { ServerInsights } from './ServerInsights'

export function ProfileInsights({ person, self, time }: { person: Person; self: boolean; time: boolean }) {
  const { account } = useSession()
  const title = self ? 'How you’re doing' : `How ${person.n.split(' ')[0] ?? person.n} is doing`
  return account ? (
    <ServerInsights staffId={person.id} accountId={person.srv?.accountId ?? null} title={title} self={self} work time={time} />
  ) : (
    <SeedInsights person={person} title={title} self={self} work time={time} />
  )
}
