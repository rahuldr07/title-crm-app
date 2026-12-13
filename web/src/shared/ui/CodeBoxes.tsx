import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { cn } from '@/shared/lib/cn'

const SIZE = 6

export function CodeBoxes({ value, onChange, onDone, disabled, invalid, describedBy }: { value: string; onChange: (next: string) => void; onDone: (code: string) => void; disabled?: boolean; invalid?: boolean; describedBy?: string }) {
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const focus = (i: number) => boxes.current[Math.max(0, Math.min(SIZE - 1, i))]?.focus()

  const put = (at: number, text: string) => {
    const digits = text.replace(/\D/g, '')
    if (!digits) return
    const next = (value.slice(0, at) + digits).slice(0, SIZE)
    onChange(next)
    focus(next.length)
    if (next.length === SIZE) onDone(next)
  }

  const key = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault()
      const at = value[i] ? i : i - 1
      if (at < 0) return
      onChange(value.slice(0, at))
      focus(at)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      focus(i - 1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      focus(Math.min(i + 1, value.length))
    }
  }

  const paste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    put(i, e.clipboardData.getData('text'))
  }

  return (
    <div role="group" aria-label="Six-digit code" aria-describedby={describedBy} className="flex items-center gap-2">
      {Array.from({ length: SIZE }, (_, i) => (
        <span key={i} className="contents">
          {i === 3 ? <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-(--border)" /> : null}
          <input
            ref={(el) => {
              boxes.current[i] = el
            }}
            aria-label={`Digit ${i + 1} of ${SIZE}`}
            aria-invalid={invalid || undefined}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={SIZE}
            disabled={disabled}
            value={value[i] ?? ''}
            onFocus={() => {
              if (i > value.length) focus(value.length)
            }}
            onChange={(e) => put(i, e.target.value)}
            onKeyDown={(e) => key(i, e)}
            onPaste={(e) => paste(i, e)}
            className={cn(
              'h-14 w-11 rounded-ctl border-(length:--bw) border-(--ref-field) bg-(--card) text-center font-(family-name:--font-mono) text-2xl font-semibold text-(--foreground) outline-none transition-colors focus:border-(--primary) focus:outline-2 focus:outline-offset-2 focus:outline-(--primary) disabled:opacity-60 sm:w-12',
              value[i] && 'border-(--primary)',
              invalid && 'border-(--danger-solid)',
            )}
          />
        </span>
      ))}
    </div>
  )
}
