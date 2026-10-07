import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Input } from '@/shared/ui/Controls'
import { CODE_LENGTH, digitsOnly } from './signInFlow'

export function CodeBoxes({
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
}: {
  value: string
  onChange: (code: string) => void
  onComplete: (code: string) => void
  disabled?: boolean
  invalid?: boolean
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    boxes.current[0]?.focus()
  }, [])

  const put = (code: string, at: number) => {
    onChange(code)
    boxes.current[Math.min(at, CODE_LENGTH - 1)]?.focus()
    if (code.length === CODE_LENGTH) onComplete(code)
  }

  const typed = (index: number, raw: string) => {
    const digits = digitsOnly(raw)
    if (!digits) return
    const code = digitsOnly(value.slice(0, index) + digits)
    put(code, code.length)
  }

  const key = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault()
      const cut = value[index] ? index : Math.max(0, index - 1)
      onChange(value.slice(0, cut))
      boxes.current[cut]?.focus()
    } else if (event.key === 'ArrowLeft') {
      boxes.current[Math.max(0, index - 1)]?.focus()
    } else if (event.key === 'ArrowRight') {
      boxes.current[Math.min(CODE_LENGTH - 1, index + 1)]?.focus()
    }
  }

  const pasted = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    const code = digitsOnly(event.clipboardData.getData('text'))
    if (code) put(code, code.length)
  }

  return (
    <div className="si-code" role="group" aria-label="Six-digit sign-in code">
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <Input
          key={index}
          bare
          ref={(el) => {
            boxes.current[index] = el
          }}
          label={`Digit ${index + 1} of ${CODE_LENGTH}`}
          className="si-code-box"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={CODE_LENGTH}
          value={value[index] ?? ''}
          disabled={disabled}
          {...(invalid ? { 'aria-invalid': true } : {})}
          data-filled={value[index] ? '' : undefined}
          onChange={(event) => typed(index, event.target.value)}
          onKeyDown={(event) => key(index, event)}
          onPaste={pasted}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  )
}
