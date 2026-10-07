import { z } from 'zod/mini'
import { errorFor, type AppError } from '@/shared/lib/errors'

const text = z.optional(z.string())

const Problem = z.object({
  detail: text,
  message: text,
  error: text,
  code: text,
  request_id: z.nullish(z.string()),
  fields: z.optional(z.record(z.string(), z.string())),
  confirm: z.optional(z.array(z.string())),
})

const seconds = (header: string | null): number | undefined =>
  header && /^\d+$/.test(header.trim()) ? Number(header) : undefined

export async function problemOf(res: Response): Promise<AppError> {
  const parsed = Problem.safeParse(await res.json().catch(() => null))
  const body = parsed.success ? parsed.data : {}
  return errorFor(res.status, body.detail ?? body.message ?? body.error, {
    code: body.code,
    requestId: res.headers.get('x-request-id') ?? body.request_id ?? undefined,
    fields: body.fields,
    confirm: body.confirm,
    retryAfter: seconds(res.headers.get('retry-after')),
  })
}
