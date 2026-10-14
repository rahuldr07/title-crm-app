import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Input } from '@/shared/ui/Controls'
import { CODE_LENGTH, clearCode, digitAt, editCode, isComplete } from './signInFlow'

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

  const was = useRef(disabled)

  useEffect(() => {
    boxes.current[0]?.focus()
  }, [])

  useEffect(() => {
    if (was.current && !disabled && !value) boxes.current[0]?.focus()
    was.current = disabled
  }, [disabled, value])

  const put = (edit: { code: string; at: number }) => {
    onChange(edit.code)
    boxes.current[edit.at]?.focus()
    if (isComplete(edit.code)) onComplete(edit.code)
  }

  const typed = (index: number, raw: string, typing = true) => {
    const edit = editCode(value, index, raw, typing)
    if (edit.code !== value) put(edit)
  }

  const key = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault()
      const edit = clearCode(value, index)
      onChange(edit.code)
      boxes.current[edit.at]?.focus()
    } else if (event.key === 'ArrowLeft') {
      boxes.current[Math.max(0, index - 1)]?.focus()
    } else if (event.key === 'ArrowRight') {
      boxes.current[Math.min(CODE_LENGTH - 1, index + 1)]?.focus()
    }
  }

  const pasted = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    typed(index, event.clipboardData.getData('text'), false)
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
          value={digitAt(value, index)}
          disabled={disabled}
          {...(invalid ? { 'aria-invalid': true } : {})}
          data-filled={digitAt(value, index) ? '' : undefined}
          onChange={(event) => typed(index, event.target.value)}
          onKeyDown={(event) => key(index, event)}
          onPaste={(event) => pasted(index, event)}
          onFocus={(event) => event.target.select()}
        />
      ))}
    </div>
  )
}
