import { ClientList } from '@/shared/editors/ClientList'
import { useBook } from '@/domain/clients/clientBook'
import { ProductsCard } from './ProductsCard'

export function ClientsTab() {
  const { server, caps } = useBook()
  return (
    <>
      <ClientList />
      {server && caps.viewClients ? <ProductsCard /> : null}
    </>
  )
}
