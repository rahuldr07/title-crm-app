import type { WireStep } from './giveOut.api'

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

function stepText(step: WireStep, dept: string, product: string): string {
  const left = `${step.left} left`
  if (step.rule === 'department') return `Department: ${dept} — ${people(step.left)}`
  if (step.rule === 'product') return `Level covers ${product} — ${left}`
  if (step.rule === 'availability') return `Available on the day — ${left}`
  if (step.rule === 'target') return `Under target — ${left}`
  if (step.rule === 'self_review') return `Did not work the stage being checked — ${left}`
  if (step.rule === 'emptiest') return `Picked: ${step.note.replace(/^Most room: (.+?)(?: before this)?$/, 'most room $1')}`
  if (step.rule.startsWith('rule:')) return `Rule “${step.rule.slice(5)}” — ${left}`
  return step.note
}

export const stepsText = (trace: readonly WireStep[], dept: string, product: string): string[] => trace.map((s) => stepText(s, dept, product))
