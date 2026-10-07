type Level = 'debug' | 'info' | 'warn' | 'error'

interface LogContext {
  route?: string | undefined
  tenant?: string | undefined
  role?: string | undefined
  requestId?: string | undefined
}

export interface LogEntry extends LogContext {
  level: Level
  message: string
  detail?: unknown
}

const HIDDEN = '[redacted]'
const DEEPEST = 6

const PRIVATE = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /\b[A-Z]{5}\d{4}[A-Z]\b/g,
  /\b[A-Z]{4}0[A-Z\d]{6}\b/g,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
  /(?:\+\d{1,3}[\s-]?)?(?:\(\d{3}\)\s?\d{3}[\s.-]?\d{4}|\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}|\b\d{5}[\s-]?\d{5})\b/g,
  /\b\d{9,18}\b/g,
]

const SECRET_KEYS = new Set(['password', 'token', 'secret', 'authorization', 'pan', 'aadhaar', 'account', 'uan', 'esic', 'email', 'phone'])

const secretKey = (key: string) =>
  key
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .some((word) => SECRET_KEYS.has(word) || SECRET_KEYS.has(word.replace(/s$/, '')))

const redactText = (text: string) => PRIVATE.reduce((s, re) => s.replace(re, HIDDEN), text)

function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return redactText(value)
  if (typeof value === 'number' || typeof value === 'bigint') return redactText(String(value)) === String(value) ? value : HIDDEN
  if (value instanceof Error) return redactText(value.stack ?? value.message)
  if (value === null || typeof value !== 'object') return value
  if (depth >= DEEPEST) return HIDDEN
  if (Array.isArray(value)) return value.map((v: unknown) => redact(v, depth + 1))
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, secretKey(k) ? HIDDEN : redact(v, depth + 1)]))
}

const toConsole = ({ level, message, detail, ...context }: LogEntry): void =>
  console[level](`[titlecrm] ${message}`, ...(detail === undefined ? [] : [detail]), ...(Object.keys(context).length ? [context] : []))

let context: LogContext = {}
let sink: (entry: LogEntry) => void = toConsole

export function setLogContext(next: LogContext): void {
  context = { ...context, ...next }
}

export function setLogSink(next: (entry: LogEntry) => void): void {
  sink = next
}

const write =
  (level: Level) =>
  (message: string, detail?: unknown, extra?: LogContext): void => {
    const dev = import.meta.env.DEV
    if (!dev && (level === 'debug' || level === 'info')) return
    const known = Object.entries({ ...context, ...extra }).filter(([, v]) => v !== undefined)
    const entry: LogEntry = {
      level,
      message: redactText(message),
      ...(detail === undefined ? {} : { detail: redact(detail) }),
      ...Object.fromEntries(known),
    }
    const out = dev ? toConsole : sink
    out(entry)
  }

export const log = { debug: write('debug'), info: write('info'), warn: write('warn'), error: write('error') }
