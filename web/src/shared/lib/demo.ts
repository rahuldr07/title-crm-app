import { z } from 'zod/mini'
import { log } from './log'

const flag = z.optional(z.enum(['true', 'false', ''])).safeParse(import.meta.env.VITE_DEMO_IDENTITY)

if (!flag.success) {
  log.error('VITE_DEMO_IDENTITY must be true, false or empty, so demo sign-in stays off. Fix it in .env.production.')
}

export const DEMO_IDENTITY: boolean = import.meta.env.DEV || flag.data === 'true'

if (!import.meta.env.DEV && DEMO_IDENTITY) {
  log.warn(
    'VITE_DEMO_IDENTITY is on in a production build: sign-in accepts ' +
      'any password for any address on the roster. Remove it from .env.production ' +
      'before this build is put in front of real records.',
  )
}
