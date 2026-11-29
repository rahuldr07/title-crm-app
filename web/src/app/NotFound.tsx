import { Icon } from '@/shared/ui/Icon'
import { useGo } from '@/shared/hooks/useGo'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'

export function NotFound() {
  const navigate = useGo()
  const { can } = useSession()
  const home = can('all') ? 'dash' : 'mywork'
  const homeLabel = can('all') ? 'dashboard' : 'my work'

  return (
    <>
      <PageHead title="That page is not here" />
      <Empty
        icon={
          <Icon name="search" />
        }
        action={
          <Btn size="sm" onClick={() => navigate({ to: `/${home}` })}>
            Back to {homeLabel}
          </Btn>
        }
      >
        Nothing to show. If you reached this from a link, what it pointed at no longer exists.
      </Empty>
    </>
  )
}
