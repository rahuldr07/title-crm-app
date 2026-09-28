import { z } from 'zod/mini'

export const readCount = (text: string): number | null => {
  const v = Number(text)
  return text.trim() !== '' && Number.isFinite(v) ? v : null
}

export const countSchema = z.object({
  counted: z.pipe(
    z.string().check(z.refine((v) => (readCount(v) ?? -1) >= 0, 'What is actually in the box — zero if it is empty.')),
    z.transform((v) => readCount(v) ?? 0),
  ),
  note: z.string().check(z.trim()),
})
