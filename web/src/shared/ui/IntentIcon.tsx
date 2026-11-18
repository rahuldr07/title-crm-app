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
    <Glyph>
      <path d="M8 1.5 13.5 3.5v4c0 3.2-2.3 5.7-5.5 7-3.2-1.3-5.5-3.8-5.5-7v-4Z" />
      <path d="m5.8 8 1.6 1.6L10.4 6.5" />
    </Glyph>
  ),
  override: (
    <Glyph>
      <path d="M8 2 14.5 13.5h-13Z" />
      <path d="M8 6.5v3M8 11.6v.1" />
    </Glyph>
  ),
  loss: (
    <Glyph>
      <path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.6 8.5h6.8l.6-8.5" />
    </Glyph>
  ),
}

const TONE = { check: '', override: 'tf-dialog__icon--warning', loss: 'tf-dialog__icon--danger' }


export function IntentIcon({ intent }: { intent: keyof typeof ICON }) {
  return <span className={`tf-dialog__icon ${TONE[intent]}`}>{ICON[intent]}</span>
}
