export const SHORTCUTS = [
  { key: 'j', action: 'Move to the next row', where: 'My work — your queue' },
  { key: 'k', action: 'Move to the previous row', where: 'My work — your queue' },
  { key: 'Enter', action: 'Open the row', where: 'My work — your queue' },
  { key: 'n', action: 'Open the next order in your queue', where: 'An order' },
  { key: 'f', action: 'Finish your stage, as the Finish button does', where: 'An order' },
  { key: 'r', action: 'Go to Quality and its first rating', where: 'An order' },
  { key: '?', action: 'List these shortcuts', where: 'Anywhere' },
  { key: 'Ctrl K', action: 'Search', where: 'Anywhere' },
] as const

export type SingleKey = Exclude<(typeof SHORTCUTS)[number]['key'], 'Enter' | 'Ctrl K'>

const stored = (personId: string) => `titlecrm.singleKeys.${personId}`

export function singleKeysOn(personId: string): boolean {
  try {
    return localStorage.getItem(stored(personId)) !== 'off'
  } catch {
    return true
  }
}

export function setSingleKeys(personId: string, on: boolean) {
  try {
    localStorage.setItem(stored(personId), on ? 'on' : 'off')
  } catch {
    return
  }
}

const TYPING =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"]'

export const typingIn = (el: Element | null) => el?.closest(TYPING) != null

export const otherDialogOpen = () =>
  document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]') !== null
