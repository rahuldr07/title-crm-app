import { useGo } from '@/shared/hooks/useGo'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Glyph } from '@/shared/ui/IntentIcon'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'

export function NotFound() {
  const navigate = useGo()
  const { can } = useSession()
  const home = can('all') ? 'dash' : 'mywork'
  const homeLabel = can('all') ? 'dashboard' : 'my work'

  return (
    <>
      <PageHead title="That page is not here" sub="It may have been removed, or the link may be out of date." />
      <Empty
        icon={
          <Glyph>
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </Glyph>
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
