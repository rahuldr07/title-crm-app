import { persistedStore } from '@/shared/lib/persisted'
import { useStore } from '@/shared/lib/store'
import { refusal, type Actor } from '@/domain/auth/permissions'

type MailHandled = 'kept' | 'dismissed' | { order: string }

const store = persistedStore<Record<string, MailHandled>>('intake.mail', {})

export const useMailHandled = (): Record<string, MailHandled> => useStore(store)

export function handleMail(actor: Actor, key: string, how: MailHandled | null): string | null {
  const refused = refusal(actor, 'all', 'Handling order intake')
  if (refused) return refused
  store.update((all) => {
    const { [key]: _was, ...rest } = all
    return how ? { ...rest, [key]: how } : rest
  })
  return null
}

export const orderFromMail = (how: MailHandled | undefined): string | null => (typeof how === 'object' ? how.order : null)
