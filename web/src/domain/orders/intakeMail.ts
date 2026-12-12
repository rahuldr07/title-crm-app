import { persistedStore } from '@/shared/lib/persisted'
import { useStore } from '@/shared/lib/store'
import { refusal, type Actor } from '@/domain/auth/permissions'
import type { DraftChange } from '@/domain/intake/intake.api'

export interface DraftDecision {
  order?: string
  applied?: boolean
  dismissed?: string
  changes?: DraftChange[]
  retried?: string
}

type MailHandled = 'kept' | 'dismissed' | DraftDecision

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
