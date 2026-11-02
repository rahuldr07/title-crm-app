import type { ToastSpec } from '@/shared/lib/toastSpec'

export const movedToast = (stage: string, order: string, undo: (() => void) | null): ToastSpec => ({
  title: `Moved to ${stage}`,
  rec: order,
  ...(undo ? { action: { label: 'Undo', undo: true, on: undo } } : {}),
})
