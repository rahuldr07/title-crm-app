import { Icon } from './Icon'
import type { ReactNode } from 'react'

export const Glyph = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
)

export const PauseMark = () => (
  <svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    <path d="M3 2v6M7 2v6" />
  </svg>
)

const ICON = {
  check: (
    <Icon name="shield" />
  ),
  override: (
    <Icon name="alert" />
  ),
  loss: (
    <Icon name="trash" />
  ),
}

const TONE = { check: '', override: 'tf-dialog__icon--warning', loss: 'tf-dialog__icon--danger' }


export function IntentIcon({ intent }: { intent: keyof typeof ICON }) {
  return <span className={`tf-dialog__icon ${TONE[intent]}`}>{ICON[intent]}</span>
}
