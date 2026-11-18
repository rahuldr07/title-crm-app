import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ClientList } from '@/shared/editors/ClientList'
import { CLIENT_CAPABILITY } from '@/domain/company/clients'

export default function ClientsPage() {
  return (
    <RequireCap cap={CLIENT_CAPABILITY}>
      <PageHead band title="Clients" />
      <ClientList />
    </RequireCap>
  )
}
