import { z } from 'zod/mini'
import { amountOf } from '@/domain/clients/clients.map'
import { currentDateFormat, isDate, iso, parseDate } from '@/shared/lib/format'

const MONEY = 'An amount in dollars, like 29 or 29.50, up to two decimals.'

const price = (required: boolean) =>
  z.pipe(
    z.string(),
    z.transform((v, ctx) => {
      if (!v.trim() && !required) return ''
      const amount = amountOf(v)
      if (amount === null) ctx.issues.push({ code: 'custom', input: v, message: MONEY })
      return amount ?? ''
    }),
  )

export const rateSchema = (editing: boolean) =>
  z.object({
    pr: z.string(),
    scope: z.string(),
    from: z.pipe(
      z.string(),
      z.transform((v, ctx) => {
        if (editing) return ''
        const day = parseDate(v)
        if (!isDate(day)) ctx.issues.push({ code: 'custom', input: v, message: `Write the day as ${currentDateFormat()}.` })
        return isDate(day) ? iso(day) : ''
      }),
    ),
    amount: price(true),
    priority: price(false),
    rush: price(false),
  })
