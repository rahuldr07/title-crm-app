import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePettyBook } from '@/domain/pettyCash/pettyBook'
import { PettySettings } from './PettySettings'
import { useBox } from './pettyStore'
import { ServerPettySettings } from './server/ServerPettySettings'

function SeedPetty() {
  return <PettySettings cfg={useBox().cfg} />
}

export default function PettySettingsSection() {
  const book = usePettyBook()
  const seed = (
    <RequireCap cap="pricing" words="see petty cash">
      <SeedPetty />
    </RequireCap>
  )
  return <ServerScreen title="Petty cash" needs={['petty_cash.view']} connected={book.server} server={<ServerPettySettings />} seed={seed} />
}
