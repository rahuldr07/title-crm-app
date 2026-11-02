import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { Icon } from './navIcons'

export function NotFound() {
  const navigate = useGo()
  const { can } = useSession()
  const home = can('all') ? 'dash' : 'mywork'
  const homeLabel = can('all') ? 'dashboard' : 'my work'

  return (
    <>
      <PageHead title="That page is not here" sub="It may have been removed, or the link may be out of date." />
      <div className="tf-refusal" role="status">
        <Icon name="file" />
        <div className="tf-refusal__title">Nothing to show</div>
        <div>If you reached this from a link, what it pointed at no longer exists.</div>
        <div className="tf-refusal__actions">
          <Btn size="sm" onClick={() => navigate({ to: `/${home}` })}>
            Back to {homeLabel}
          </Btn>
        </div>
      </div>
    </>
  )
}
