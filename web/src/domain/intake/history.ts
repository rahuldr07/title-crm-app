import type { IntakeEvent, WireDraft } from './intake.api'
import { LABELS, WIRES, type FieldKey } from './takeIn'

export type Tone = 'ok' | 'warn' | 'bad'

const READS = new Set<IntakeEvent['step']>(['read_email', 'read_files', 'read_with_claude'])

const GERUND: Record<IntakeEvent['step'], string> = {
  received: 'Receiving the mail',
  read_email: 'Reading the email',
  read_files: 'Reading the files',
  read_with_claude: 'Checking with Claude',
  checked: 'Checking the details',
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

const num = (v: unknown): number => (typeof v === 'number' ? v : 0)

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`

const text = (v: unknown): string => (typeof v === 'string' ? v : '')

export function stepLine(e: IntakeEvent, from?: string): { text: string; tone: Tone } {
  const d = e.detail
  const by = e.by ?? 'a person'
  const line = (t: string, tone: Tone = 'ok') => ({ text: t, tone })
  if (e.result === 'failed') {
    const why = text(d.error) || text(d.reason)
    return line(`${GERUND[e.step]} failed${why ? `: ${why}` : ''}`, 'bad')
  }
  if (e.result === 'skipped') return line(e.step === 'read_with_claude' ? (SKIPPED[text(d.reason)] ?? 'Not checked with Claude') : `${GERUND[e.step]} was skipped`, 'warn')
  switch (e.step) {
    case 'received': {
      const kept = num(d.attachments)
      const dropped = num(d.dropped)
      return line(`Received${from ? ` from ${from}` : ''}${kept ? `, ${count(kept, 'file')} kept` : ''}${dropped ? `, ${dropped} not kept` : ''}`, dropped ? 'warn' : 'ok')
    }
    case 'read_email':
      return line(`Read the email${Array.isArray(d.fields) ? `: ${count(d.fields.length, 'detail')}` : ''}`)
    case 'read_files':
      return line(`Read ${count(num(d.files), 'file')}, ${count(num(d.pages), 'page')}`)
    case 'read_with_claude':
      return line(`Checked with Claude${Array.isArray(d.fields) ? `: ${count(d.fields.length, 'detail')}` : ''}`)
    case 'checked': {
      const left = words(Array.isArray(d.problems) && d.problems.length ? d.problems : d.missing)
      if (left.length) return line(`${left.length} to check: ${left.join(', ')}`, 'warn')
      const like = text(d.duplicate_of)
      if (like) return line(`Looks like order ${like}`, 'warn')
      return d.status === 'ready' ? line('Ready to create') : line('Needs a look', 'warn')
    }
    case 'changed':
      return line(`Changed by ${by}: ${words(d.fields).join(', ') || 'a detail'}`)
    case 'order_created':
      return line(`Order ${text(d.order_number)} ${d.applied ? 'updated' : 'created'} by ${by}`)
    case 'retried':
      return line(`Tried again by ${by}`)
    case 'dismissed':
      return line(`Dismissed by ${by}${text(d.reason) ? `: ${text(d.reason)}` : ''}`)
    case 'reopened':
      return line(`Brought back by ${by}`)
    case 'recovered':
      return line('Recovered after a stop')
  }
}

export function canRetry(d: Pick<WireDraft, 'status' | 'problem' | 'reading'>, history: readonly IntakeEvent[]): boolean {
  if ((d.status !== 'ready' && d.status !== 'needs_review') || d.reading === 'reading') return false
  if (d.problem === 'too_large' || d.problem === 'unreadable') return false
  const last = history.findLast((e) => READS.has(e.step) || e.step === 'retried')
  return last?.result === 'failed'
}
