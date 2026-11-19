import { RequireCap } from '@/shared/ui/RequireCap'
import { CLIENT_CAPABILITY } from '@/domain/company/clients'
import { useBook } from '@/domain/clients/clientBook'
import { useLeadBook } from '@/domain/leads/leadBook'
import { SeedClients } from './SeedClients'
import { ServerClients } from './ServerClients'

export default function ClientsPage() {
  const clients = useBook().server
  const leads = useLeadBook().server
  return <RequireCap cap={CLIENT_CAPABILITY}>{clients || leads ? <ServerClients /> : <SeedClients />}</RequireCap>
}
