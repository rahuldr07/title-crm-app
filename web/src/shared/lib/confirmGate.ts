export interface ConfirmReason {
  label: string
  placeholder: string
}

export interface ConfirmGate {
  reason?: ConfirmReason | undefined
  typeToConfirm?: string | undefined
}

const REASON_MIN = 3

export function canConfirm(spec: ConfirmGate, typed: string): boolean {
  const text = typed.trim()
  if (spec.typeToConfirm) return text === spec.typeToConfirm.trim()
  if (spec.reason) return text.length >= REASON_MIN
  return true
}
