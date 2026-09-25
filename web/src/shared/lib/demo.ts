import { z } from 'zod/mini'
import { log } from './log'

const env = z
  .object({ DEV: z.boolean(), VITE_DEMO_IDENTITY: z.optional(z.enum(['true', 'false'])) })
  .parse(import.meta.env)

export const DEMO_IDENTITY: boolean = env.DEV || env.VITE_DEMO_IDENTITY === 'true'

if (!env.DEV && DEMO_IDENTITY) {
  log.warn(
    'VITE_DEMO_IDENTITY is on in a production build: sign-in accepts ' +
      'any password for any address on the roster. Remove it from .env.production ' +
      'before this build is put in front of real records.',
  )
}
