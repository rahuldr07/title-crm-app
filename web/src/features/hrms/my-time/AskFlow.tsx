import { useState, type ComponentType, type ReactNode } from 'react'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { FormActions } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import type { AskKind } from './myTime'

const STEP: Record<AskKind, { name: string; title: string }> = {
  leave: { name: 'Leave', title: 'When are you off?' },
  fix: { name: 'Attendance correction', title: 'Which punch is wrong?' },
  ot: { name: 'Overtime', title: 'Which extra time?' },
  swap: { name: 'Shift swap', title: 'Who takes which shift?' },
  adv: { name: 'Advance', title: 'How much, and over how long?' },
}

const KINDS = Object.keys(STEP) as AskKind[]

const SENT = 'Sent. It is at the top of My requests.'

export type Refusals = Record<AskKind, string | null>

export function AskList({ refusals, says, onPick }: { refusals: Refusals; says: Record<AskKind, string>; onPick: (kind: AskKind) => void }) {
  return (
    <List>
      {KINDS.map((k) => (
        <ListItem key={k} wrap title={STEP[k].name} detail={refusals[k] ?? says[k]} {...(refusals[k] ? { disabled: true } : { onClick: () => onPick(k), right: <span aria-hidden>›</span> })} />
      ))}
    </List>
  )
}

export function useSent(): (m?: string | ToastSpec) => void {
  const { closeModal, toast } = useUi()
  return (m) => {
    closeModal()
    toast(typeof m === 'object' ? { ...m, title: SENT } : { title: SENT, ...(m ? { text: m } : {}) })
  }
}

export function Refusable({ refused, onBack, children }: { refused: string | null; onBack: () => void; children: ReactNode }) {
  const [held] = useState(refused)
  if (!held) return children
  return (
    <>
      <Banner tone="warning">{held}</Banner>
      <FormActions>
        <Btn variant="outline" onClick={onBack}>
          Back
        </Btn>
      </FormActions>
    </>
  )
}

export function useAskModal(
  Menu: ComponentType<{ onPick: (kind: AskKind) => void }>,
  Step: ComponentType<{ kind: AskKind; day: Date | undefined; onBack: () => void }>,
): (kind?: AskKind, day?: Date) => void {
  const { openModal } = useUi()
  function ask(kind?: AskKind, day?: Date): void {
    openModal(
      kind
        ? { title: STEP[kind].title, description: `Step 2 of 2 · ${STEP[kind].name}`, body: <Step kind={kind} day={day} onBack={() => ask()} /> }
        : { title: 'What do you want to ask for?', description: 'Step 1 of 2', body: <Menu onPick={(k) => ask(k)} /> },
    )
  }
  return ask
}
