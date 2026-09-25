const PRIVATE = [/\b[A-Z]{5}\d{4}[A-Z]\b/g, /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, /\+?\d[\d\s-]{7,}\d/g]

const redact = (v: unknown): string =>
  PRIVATE.reduce((s, re) => s.replace(re, '[redacted]'), v instanceof Error ? (v.stack ?? v.message) : String(v))

const write =
  (out: (...args: unknown[]) => void) =>
  (message: string, detail?: unknown): void =>
    out(`[titlecrm] ${message}`, ...(detail === undefined ? [] : [redact(detail)]))

export const log = { warn: write(console.warn), error: write(console.error) }
