import type { PayField, WirePay } from './staff.api'

export const PAY_FIELDS: readonly { field: PayField; label: string }[] = [
  { field: 'pan', label: 'PAN' },
  { field: 'uan', label: 'UAN — provident fund' },
  { field: 'esic_number', label: 'ESIC number' },
  { field: 'aadhaar', label: 'Aadhaar' },
  { field: 'bank_account', label: 'Bank account' },
]

export const onFile = (pay: Pick<WirePay, 'has'>, field: PayField): boolean => pay.has[field] === true

export const maskFor = (field: PayField): string => (field === 'aadhaar' ? 'XXXX XXXX ••••' : '••••••••')

export type Shown = Partial<Record<PayField, string>>

export const hide = (shown: Shown, field: PayField): Shown => {
  const { [field]: _gone, ...rest } = shown
  return rest
}

export const REVEAL_WHY = 'Showing a sealed pay detail is logged against your name.'
