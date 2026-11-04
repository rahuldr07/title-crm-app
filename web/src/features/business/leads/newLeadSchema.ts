import { z } from 'zod/mini'
import type { Lead } from '@/data/types'
import { EMAIL_ERROR, filled, isEmail, numberFrom } from '@/shared/lib/forms'

const text = () => z.string().check(z.trim())

export const newLeadSchema = z
  .object({
    co: filled('A company name is required.'),
    loc: text(),
    st: z.custom<Lead['st']>(),
    own: z.string(),
    deal: numberFrom(parseFloat),
    cn: text(),
    crole: text(),
    ce: text().check(z.refine((v) => !v || isEmail(v), EMAIL_ERROR)),
    cp: text(),
    note: filled('Write a first note — it is what the follow-up clock runs from.'),
    flag: z.boolean(),
  })
  .check(
    z.refine((d) => !!(d.cn || d.ce), {
      path: ['cn'],
      error: 'Give at least a name or an email — otherwise there is nobody to contact.',
    }),
  )

export type NewLeadInput = z.input<typeof newLeadSchema>

export const blankLead = (own: string): NewLeadInput => ({
  co: '',
  loc: '',
  st: 'new',
  own,
  deal: '',
  cn: '',
  crole: '',
  ce: '',
  cp: '',
  note: '',
  flag: false,
})
