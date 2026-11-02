import type { ToastSpec } from '@/shared/lib/toastSpec'

export const assignedToast = (title: string, order: string, before: string | null, undo: () => void): ToastSpec => ({
  title,
  rec: order,
  text: before ? `${before} had it before.` : 'Nobody had it before.',
  action: { label: 'Undo', undo: true, on: undo },
})

export const movedToast = (stage: string, order: string, undo: (() => void) | null): ToastSpec => ({
  title: `Moved to ${stage}`,
  rec: order,
  ...(undo ? { action: { label: 'Undo', undo: true, on: undo } } : {}),
})
