import type { IntakeEvent, WireDraft } from './intake.api'
import { REASON_WORDS } from './today'
import { KINDS, LABELS, problemOfMail, WIRES, type FieldKey } from './takeIn'

export type Tone = 'ok' | 'warn' | 'bad'

const READS = new Set<string>(['read_email', 'read_files', 'read_with_claude'])

const GERUND: Record<string, string> = {
  received: 'Receiving the mail',
  read_email: 'Reading the email',
  read_files: 'Reading the files',
  read_with_claude: 'Checking with Claude',
  checked: 'Checking the details',
  matched: 'Matching a learned name',
  changed: 'Changing a detail',
  order_created: 'Creating the order',
  retried: 'Trying again',
  dismissed: 'Dismissing the mail',
  reopened: 'Bringing the mail back',
  recovered: 'Recovering the mail',
}

const SKIPPED: Record<string, string> = {
  'no key': 'Not checked with Claude (not switched on)',
  closed: 'Not checked with Claude (row already closed)',
  'nothing to send': 'Not checked with Claude (nothing to send)',
}

const KEY_OF = new Map(Object.entries(WIRES).flatMap(([key, wires]) => wires.map((w) => [w, key as FieldKey] as const)))

const words = (list: unknown): string[] => [
  ...new Set((Array.isArray(list) ? list : []).map((w) => String(w)).map((w) => { const key = KEY_OF.get(w); return key ? LABELS[key].toLowerCase() : w.replace(/_/g, ' ') })),
]

const kindWord = (k: unknown): string | null => (typeof k === 'string' && Object.hasOwn(KINDS, k) ? KINDS[k as keyof typeof KINDS].word : null)

const num = (v: unknown): number => (typeof v === 'number' ? v : 0)

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

const megabytes = (bytes: unknown): string => {
  if (typeof bytes !== 'number' || bytes <= 0) return ''
  const mb = bytes / 1_000_000
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`
}

const tooLarge = (bytes: unknown): string => {
  const size = megabytes(bytes)
  return size ? `too large to read (${size})` : 'too large to read'
}

const notAutomatic = (d: IntakeEvent['detail']): string => {
  const reason = text(d.reason)
  if (reason === 'not_ready') {
    const why = (Array.isArray(d.reasons) ? d.reasons : []).map((r) => REASON_WORDS[String(r)] ?? String(r).replace(/_/g, ' ').toLowerCase())
    return why.length ? `not ready (${why.join(', ')})` : 'not ready'
  }
  if (reason === 'intake.duplicate_order') return REASON_WORDS.duplicate?.toLowerCase() ?? 'duplicate'
  if (reason.includes('.')) return 'it was refused'
  return REASON_WORDS[reason]?.toLowerCase() ?? (reason.replace(/_/g, ' ') || 'no reason given')
}

const FAILURES: Record<string, string> = {
  unreadable: 'could not be read',
  not_fetched: 'could not be fetched',
  stopped: 'the reading stopped',
  stalled: 'the reading stopped',
  'no answer': 'Claude gave no answer',
}

const whyFailed = (d: IntakeEvent['detail']): string => {
  const code = text(d.reason) === 'not_fetched' ? 'not_fetched' : text(d.error) || text(d.reason)
  if (!code) return ''
  return code === 'too_large' ? tooLarge(d.bytes) : (FAILURES[code] ?? 'something went wrong')
}

export function problemLine(problem: string, history: readonly IntakeEvent[]): string {
  if (problem !== 'too_large') return problemOfMail(problem).line
  const size = megabytes(history.find((e) => e.step === 'received')?.detail.bytes)
  return `This mail is too large to read${size ? ` (${size})` : ''}. Ask the client to send it again.`
}

export function stepLine(e: IntakeEvent, from?: string): { text: string; tone: Tone } {
  const d = e.detail
  const by = e.by ?? 'a person'
  const line = (t: string, tone: Tone = 'ok') => ({ text: t, tone })
  const gerund = GERUND[e.step]
  if (!gerund) {
    const name = e.step.replace(/_/g, ' ')
    return line(`${name.charAt(0).toUpperCase()}${name.slice(1)} ${e.result}`, e.result === 'done' ? 'ok' : e.result === 'failed' ? 'bad' : 'warn')
  }
  if (e.result === 'failed') {
    const why = whyFailed(d)
    return line(`${gerund} failed${why ? `: ${why}` : ''}`, 'bad')
  }
  if (e.result === 'skipped' && e.step === 'order_created') return line(`Not created automatically: ${notAutomatic(d)}`, 'warn')
  if (e.result === 'skipped') return line(e.step === 'read_with_claude' ? (SKIPPED[text(d.reason)] ?? 'Not checked with Claude') : `${gerund} was skipped`, 'warn')
  switch (e.step) {
    case 'received': {
      const kept = num(d.attachments)
      const dropped = num(d.dropped)
      return line(`Received${from ? ` from ${from}` : ''}${kept ? `, ${count(kept, 'file')} kept` : ''}${dropped ? `, ${dropped} not kept` : ''}`, dropped ? 'warn' : 'ok')
    }
    case 'read_email':
      return line(`Read the email${typeof d.fields === 'number' ? `: ${count(d.fields, 'detail')}` : ''}`)
    case 'read_files':
      return line(`Read ${count(num(d.files), 'file')}, ${count(num(d.pages), 'page')}`)
    case 'read_with_claude': {
      const orders = num(d.kept) && num(d.kept) < num(d.orders) ? ` · first ${num(d.kept)} of ${num(d.orders)} orders read; the rest need a person` : num(d.orders) > 1 ? ` · ${num(d.orders)} orders` : ''
      const sorted = kindWord(d.kind)
      return line(`Checked with Claude${typeof d.fields === 'number' ? `: ${count(d.fields, 'detail')}` : ''}${orders}${sorted ? ` · sorted as ${sorted}` : ''}`)
    }
    case 'checked': {
      const waiting = kindWord(d.kind)
      if (waiting) return line(`Waiting for a person: ${waiting}`, 'warn')
      if (d.would_create === true) return line('Ready; clean enough to create automatically')
      const left = words(Array.isArray(d.problems) && d.problems.length ? d.problems : d.missing)
      if (left.length) return line(`${left.length} to check: ${left.join(', ')}`, 'warn')
      const like = text(d.duplicate_of)
      if (like) return line(`Looks like order ${like}`, 'warn')
      return d.status === 'ready' ? line('Ready to create') : line('Needs a look', 'warn')
    }
    case 'matched':
      return line(`Matched the ${words([d.field])[0] ?? 'detail'} from a learned name: “${text(d.text)}”`)
    case 'changed':
      return line(`Changed by ${by}: ${words(d.fields).join(', ') || 'a detail'}${Array.isArray(d.learned) && d.learned.length ? ' · remembered for next time' : ''}${Array.isArray(d.forgotten) && d.forgotten.length ? ' · address forgotten, it was used for two clients' : ''}`)
    case 'order_created':
      if (d.automatic) return line(`Order ${text(d.order_number)} created automatically`)
      return line(`Order ${text(d.order_number)} ${d.applied ? 'updated' : 'created'} by ${by}`)
    case 'retried':
      return line(`Tried again by ${by}`)
    case 'dismissed':
      return line(`Dismissed by ${by}${text(d.reason) ? `: ${text(d.reason)}` : ''}`)
    case 'reopened':
      return line(text(d.reason) ? `Brought back: ${text(d.reason).replace(/\.$/, '').toLowerCase()}` : `Brought back by ${by}`)
    default:
      return line('Recovered after a stop')
  }
}

export function canRetry(d: Pick<WireDraft, 'status' | 'problem' | 'reading'>, history: readonly IntakeEvent[]): boolean {
  if ((d.status !== 'ready' && d.status !== 'needs_review') || d.reading === 'reading') return false
  if (d.problem === 'not_fetched') return true
  if (d.problem === 'too_large' || d.problem === 'unreadable') return false
  const last = history.findLast((e) => READS.has(e.step) || e.step === 'retried')
  return last?.result === 'failed'
}
