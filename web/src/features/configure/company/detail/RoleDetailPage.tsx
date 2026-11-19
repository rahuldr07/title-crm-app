import { useParams } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { AreaRoleForm } from '@/shared/editors/AreaRoleForm'
import { useRoleRemoval } from '@/shared/editors/useRoleRemoval'
import { useRoles } from '@/domain/auth/roles'

const BACK = { to: '/settings/company', label: 'Roles', search: { tab: 'Roles' } }

export default function RoleDetailRoute() {
  const { roleId } = useParams({ from: '/roles/$roleId' })
  return (
    <RequireCap cap="people">
      <RoleDetail key={roleId} roleId={roleId} />
    </RequireCap>
  )
}

function RoleDetail({ roleId }: { roleId: string }) {
  const navigate = useGo()
  const { toast } = useUi()
  const roles = useRoles()
  const remove = useRoleRemoval()
  const fresh = roleId === 'new'
  const r = roles.find((x) => x.id === roleId)
  const back = () => navigate({ to: '/settings/$section', params: { section: 'company' }, search: { tab: 'Roles' } })
  if (!fresh && !r) return <NotFoundRecord what="role" backTo="/settings/company" backLabel="Roles" search={{ tab: 'Roles' }} />
  return (
    <>
      <PageHead
        band
        parent={BACK}
        title={fresh ? 'New role' : `Edit ${r?.n ?? ''}`}
        sub="Tick what the role can do in each module, and whose records it reaches."
      />
      <AreaRoleForm
          id={fresh ? undefined : roleId}
          onCancel={back}
          onRemove={(id) =>
            remove(id, (m) => {
              back()
              toast(m)
            })
          }
          onDone={(m) => {
            back()
            toast(m)
          }}
        />
    </>
  )
}
