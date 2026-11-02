import type { ToastSpec } from '@/shared/lib/toastSpec'

export const assignedToast = (title: string, order: string, text: string, undo: (() => void) | null): ToastSpec => ({
  title,
  rec: order,
  text,
  ...(undo ? { action: { label: 'Undo', undo: true, on: undo } } : {}),
})
