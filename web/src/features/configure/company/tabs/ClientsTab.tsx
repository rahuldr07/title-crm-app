import { ClientList } from '@/shared/editors/ClientList'
import { useBook } from '@/domain/clients/clientBook'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { ProductsCard } from './ProductsCard'

export function ClientsTab() {
  const { server, caps } = useBook()
  const { can } = useSession()
  const go = useGo()
  return (
    <>
      {can('pricing') ? (
        <Banner
          tone="info"
          title="Clients have their own page"
          action={
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/clients' })}>
              Open Clients
            </Btn>
          }
        >
          This is the same list as Business › Clients, where each client also shows its rates and invoices.
        </Banner>
      ) : null}
      <ClientList />
      {server && caps.viewClients ? <ProductsCard /> : null}
    </>
  )
}
