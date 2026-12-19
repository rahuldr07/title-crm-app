import { recoveryFile } from '@/domain/auth/totp'
import { downloadText } from '@/shared/lib/csv'
import { iso } from '@/shared/lib/format'
import { wallNow } from '@/shared/lib/clock'
import type { Toast } from '@/shared/ui/toasts'

export const saveCodes = (codes: readonly string[], who: string) => {
  const today = iso(wallNow())
  downloadText(`title-crm-recovery-codes-${today}.txt`, recoveryFile(codes, who, today), 'text/plain;charset=utf-8')
}

export const copyCodes = (codes: readonly string[], toast: Toast) =>
  void navigator.clipboard.writeText(codes.join('\n')).then(
    () => toast({ title: 'Recovery codes copied', text: 'Paste them into your password manager now.', tone: 'mini' }),
    () => toast({ title: 'Could not copy', text: 'Your browser blocked the clipboard. Download the codes instead.', tone: 'err' }),
  )
