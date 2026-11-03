import { createPortal } from 'react-dom'
import { Checkbox } from './Controls'

export function BulkBar({ count, noun, onCopy, onClear }: { count: number; noun: string; onCopy: () => void; onClear: () => void }) {
  return createPortal(
    <div className="tf-bulk" role="region" aria-label={`Selected ${noun}`}>
      <span className="mr-2">
        <b>{count}</b> selected
      </span>
      <button type="button" onClick={onCopy}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </svg>
        Copy
      </button>
      <button type="button" aria-label="Clear selection" onClick={onClear}>
        ✕
      </button>
    </div>,
    document.body,
  )
}

export function TickAll({ label, all, some, onChange }: { label: string; all: boolean; some: boolean; onChange: () => void }) {
  return (
    <th scope="col" className="tf-table__tick">
      <Checkbox
        label={label}
        checked={all}
        ref={(el: HTMLInputElement | null) => {
          if (el) el.indeterminate = some && !all
        }}
        onChange={onChange}
      />
    </th>
  )
}

export function TickRow({ label, on, onTick }: { label: string; on: boolean; onTick: (range: boolean) => void }) {
  return (
    <td className="tf-table__tick" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Checkbox
        label={label}
        checked={on}
        onClick={(e: React.MouseEvent<HTMLInputElement>) => onTick(e.shiftKey)}
      />
    </td>
  )
}
