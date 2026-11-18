import { z } from 'zod/mini'
import { filled, numberFrom } from '@/shared/lib/forms'
import { CHARGE_KINDS, PAID_HOW, type ChargeKind, type PaidHow } from '@/domain/orders/orders.api'

export const CHARGE_WORDS: Record<ChargeKind, string> = {
  county_copy: 'County copy fee',
  certified_copy: 'Certified copy',
  recording: 'Recording fee',
  court: 'Court or docket fee',
  tax_certificate: 'Tax certificate',
  abstractor: 'Third-party abstractor',
  courier: 'Courier',
  other: 'Other',
}

export const PAID_WORDS: Record<PaidHow, string> = { company_card: 'Company card', petty_cash: 'Petty cash', own_money: 'My own money' }

const amount = numberFrom((v) => Math.round(parseFloat(v) * 100) / 100).check(z.gt(0, 'An amount above zero — a cost line without one cannot be billed on.'))

export const costSchema = z.object({
  what: filled('A description — a cost line without one cannot be billed on.'),
  amount,
})

export const chargeSchema = z
  .object({
    kind: z.enum(CHARGE_KINDS),
    what: z.string().check(z.trim()),
    payee: z.string().check(z.trim()),
    paidHow: z.enum(PAID_HOW),
    receipt: z.boolean(),
    amount,
  })
  .check(z.refine((v) => v.kind !== 'other' || !!v.what, { path: ['what'], message: 'Say what the charge was for when the kind is Other.' }))
