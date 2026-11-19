import { Field } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Controls'
import { Inline } from '@/shared/ui/Layout'

export function NumberField({
  id,
  label,
  value,
  suffix,
  hint,
  step,
  onChange,
  invalid,
}: {
  id: string
  label: string
  value: number
  suffix?: string
  hint: string
  step?: number
  onChange: (v: number) => void
  invalid?: boolean
}) {
  return (
    <Field label={label} id={id} hint={hint}>
      <Inline gap={8}>
        <Input
          field
          mono
          type="number"
          min={0}
          step={step}
          value={value}
          className="w-24"
          {...(invalid ? { 'aria-invalid': true } : {})}
          onChange={(e) => {
            const n = parseFloat(e.target.value)
            if (n >= 0) onChange(n)
          }}
        />
        {suffix ? (
          <span className="tf-muted text-13">{suffix}</span>
        ) : null}
      </Inline>
    </Field>
  )
}
