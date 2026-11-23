export const SHORTCUTS = [
  { key: 'j', action: 'Move to the next row', where: 'My work — next up' },
  { key: 'k', action: 'Move to the previous row', where: 'My work — next up' },
  { key: 'Enter', action: 'Open the row', where: 'My work — next up' },
  { key: 'n', action: 'Open the next order in your queue', where: 'An order' },
  { key: 'f', action: 'Finish your stage, as the Finish button does', where: 'An order' },
  { key: 'r', action: 'Go to Quality and its first rating', where: 'An order' },
  { key: 'o', action: "Show or hide the client's order form", where: 'An order or the Order inbox' },
  { key: 'j', action: 'Move to the next email (↓ does the same)', where: 'Order inbox' },
  { key: 'k', action: 'Move to the previous email (↑ does the same)', where: 'Order inbox' },
  { key: 'Enter', action: 'Create the order, or update the one it revises', where: 'Order inbox' },
  { key: '/', action: 'Search the orders', where: 'Orders' },
  { key: '/', action: 'Find a setting', where: 'Settings' },
  { key: '[', action: 'Go to the previous page', where: 'A paged table' },
  { key: ']', action: 'Go to the next page', where: 'A paged table' },
  { key: 'x', action: 'Tick or untick the focused row', where: 'A table' },
  { key: 'c', action: 'Open or close chat', where: 'Anywhere' },
  { key: '?', action: 'List these shortcuts', where: 'Anywhere' },
  { key: 'Ctrl K', action: 'Search', where: 'Anywhere' },
] as const

export type SingleKey = Exclude<(typeof SHORTCUTS)[number]['key'], 'Enter' | 'Ctrl K'>

const stored = (personId: string) => `titlecrm.singleKeys.${personId}`
const chosen = new Map<string, boolean>()

export function singleKeysOn(personId: string): boolean {
  const kept = chosen.get(personId)
  if (kept !== undefined) return kept
  try {
    return localStorage.getItem(stored(personId)) !== 'off'
  } catch {
    return true
  }
}

export function setSingleKeys(personId: string, on: boolean) {
  chosen.set(personId, on)
  try {
    localStorage.setItem(stored(personId), on ? 'on' : 'off')
  } catch {
    return
  }
}

const BLOCKING =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"], [role="dialog"], [role="alertdialog"], [data-chat]'

export const shortcutAllowed = (target: EventTarget | null) => !(target as Element | null)?.closest?.(BLOCKING)

export const otherDialogOpen = () =>
  document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]') !== null
