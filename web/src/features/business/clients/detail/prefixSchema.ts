import { z } from 'zod/mini'
import type { Client } from '@/data/types'
import { filled } from '@/shared/lib/forms'
import { clashOf } from './prefixes'

function clashProblem(client: Client, v: string): string | null {
  const clash = v ? clashOf(v) : null
  if (!clash) return null
  const [who, existing] = clash
  if (existing === v) {
    return who === client.n
      ? `${client.n} already claims ${v}.`
      : `${v} already belongs to ${who}. One prefix cannot resolve to two clients.`
  }
  return who === client.n
    ? `${v} overlaps ${existing}, which ${client.n} already claims. An order number matching one matches the other, so only one of them can decide where the mail goes.`
    : `${v} overlaps ${existing}, already used by ${who}. Overlapping prefixes route mail to whichever matches first, which is not a decision anyone made.`
}

export const prefixSchema = (client: Client) =>
  z.object({
    prefix: filled('A prefix cannot be empty.').check(
      z.superRefine((v, ctx) => {
        const problem = clashProblem(client, v)
        if (problem) ctx.issues.push({ code: 'custom', message: problem, input: v })
      }),
    ),
  })
