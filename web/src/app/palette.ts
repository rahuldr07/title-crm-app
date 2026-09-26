import type { Person } from '@/data/types'
import { visibleNav } from '@/domain/auth/permissions'
import type { PaletteGroup } from '@/shared/ui/Palette'

export const paletteGroups = (person: Person | undefined): PaletteGroup[] => [
  {
    heading: 'Pages',
    items: visibleNav(person).flatMap((g) => g.t.map(([label, route]) => ({ key: `/${route}`, label, hint: g.l }))),
  },
]

export const isPaletteKey = (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'

export const otherDialogOpen = () =>
  document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]') !== null
