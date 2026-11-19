import type { ConfirmSpec } from '@/shared/ui/Confirm'
import { Refusal } from '@/shared/lib/refusal'

export const loseSpec = (co: string, lose: (why: string) => string | null | Promise<string | null>, done: (why: string) => void): ConfirmSpec => ({
  intent: 'check',
  title: `Mark ${co} lost?`,
  body: 'The reason is kept on the prospect, so the next person knows why.',
  confirm: 'Mark lost',
  cancel: 'Keep it open',
  reason: { label: 'Why was it lost?', placeholder: 'For example: went with a cheaper vendor' },
  onConfirm: async (why) => {
    const text = why?.trim() ?? ''
    const refused = await lose(text)
    if (refused) throw new Refusal(refused)
    done(text)
  },
})
