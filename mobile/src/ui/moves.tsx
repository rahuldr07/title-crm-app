import { useState } from 'react'
import { Alert, Pressable, TextInput, View, type TextStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { useAddCost, useMove, usePause, useStart } from '@/data/hooks'
import type { CostInput, MoveInput, OrderDetail, Stage, Target } from '@/data/types'
import { isWaitCode, layout, radius, space, STAGES, statusLabel, type, useTheme, WAITS, type WaitsOn } from '@/theme'
import { feel } from './haptics'
import { Button, Card, Field, Icon, Linger, ListRow, Segmented, Sheet, Text } from './kit'

const SCORES: [number, string][] = [
  [1, 'Critical'],
  [2, 'Non critical'],
  [3, 'MIS'],
  [4, 'Average'],
  [5, 'Good'],
]
const DEFECT_AT = 3

const DELIVERY: readonly (readonly ['email' | 'qualia' | 'titleflow', string])[] = [
  ['email', 'Email'],
  ['qualia', 'Qualia'],
  ['titleflow', 'Titleflow'],
]

const WAITS_ON: readonly (readonly [WaitsOn, string])[] = [
  ['client', 'The client'],
  ['county', 'The county'],
  ['lead', 'A lead'],
]

const KINDS: [CostInput['kind'], string][] = [
  ['county_copy', 'County copy fee'],
  ['certified_copy', 'Certified copy'],
  ['recording', 'Recording fee'],
  ['court', 'Court or docket fee'],
  ['tax_certificate', 'Tax certificate'],
  ['abstractor', 'Third-party abstractor'],
  ['courier', 'Courier'],
  ['other', 'Other'],
]

const PAID_HOW: readonly (readonly [NonNullable<CostInput['paid_how']>, string])[] = [
  ['company_card', 'Company card'],
  ['petty_cash', 'Petty cash'],
  ['own_money', 'My own money'],
]

const stageIndex = (code: string) => STAGES.indexOf(code as (typeof STAGES)[number])
const goesBack = (from: string, t: Target) => t.kind === 'main' && stageIndex(t.code) >= 0 && stageIndex(from) >= 0 && stageIndex(t.code) < stageIndex(from)

export function moveLabel(o: OrderDetail, t: Target): string {
  if (isWaitCode(t.code)) return `Move to ${WAITS[t.code]!.label}`
  if (t.code === 'sent') return 'Mark sent'
  if (isWaitCode(o.status)) return `It is in: resume ${statusLabel(t.code).toLowerCase()}`
  if (goesBack(o.status, t)) return `Send back to ${statusLabel(t.code)}`
  if (o.status.endsWith('_qc')) return `Rate, pass to ${statusLabel(t.code)}`
  return `Pass to ${statusLabel(t.code)}`
}

function Input({ value, onChange, placeholder, label, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; autoFocus?: boolean }) {
  const { c } = useTheme()
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={c.textMuted}
      multiline
      autoFocus={autoFocus}
      accessibilityLabel={label}
      style={[type.body as TextStyle, { minHeight: 84, borderRadius: radius.card, borderWidth: 1, borderColor: c.borderStrong, padding: space[3], color: c.text, backgroundColor: c.surface, textAlignVertical: 'top' }]}
    />
  )
}

function Caption({ children }: { children: string }) {
  return (
    <Text v="footnote" tone="secondary" style={{ fontWeight: '600' }}>
      {children}
    </Text>
  )
}

function MoveSheet({ o, target, busy, onClose, onSubmit }: { o: OrderDetail; target: Target; busy: boolean; onClose: () => void; onSubmit: (x: Omit<MoveInput, 'to'>) => void }) {
  const { c } = useTheme()
  const back = goesBack(o.status, target)
  const sending = target.code === 'sent'
  const rating = target.needs_rating
  const worker = o.stages.find((s) => s.stage === (o.status.replace('_qc', '') as Stage))?.finished_by_name ?? null
  const nextHolder = o.stages.find((s) => s.stage === target.code)?.assignee_name ?? null
  const [score, setScore] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [delivery, setDelivery] = useState<'email' | 'qualia' | 'titleflow'>('email')
  const defect = rating && score !== null && score <= DEFECT_AT
  const textNeeded = target.needs_reason || back || !!defect
  const ok = (!rating || score !== null) && (!textNeeded || text.trim().length > 2)
  const title = rating && !back ? `Check ${worker ? `${worker.split(' ')[0]}'s` : 'the'} ${statusLabel(o.status.replace('_qc', '')).toLowerCase()}` : moveLabel(o, target)
  const subtitle = back ? 'Say what needs fixing so it is put right the first time.' : sending ? 'Pick how it went to the client.' : rating ? 'Score the work you checked. You cannot rate your own work.' : `It goes to ${statusLabel(target.code)}${nextHolder ? ` with ${nextHolder}` : ''}.`
  const placeholder = back ? 'What needs fixing?' : defect ? 'What was wrong: field and page' : nextHolder ? `Note for ${nextHolder.split(' ')[0]} at ${statusLabel(target.code)} (optional)` : `Note for ${statusLabel(target.code)} (optional)`
  return (
    <Sheet open onClose={onClose} title={title} subtitle={subtitle}>
      {rating ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {SCORES.map(([n, name]) => {
            const on = score === n
            return (
              <Pressable key={n} accessibilityRole="button" accessibilityLabel={`Score ${n}, ${name}`} accessibilityState={{ selected: on }} onPress={() => (feel('pick'), setScore(n))} style={{ flex: 1, paddingVertical: space[2], borderRadius: radius.control, alignItems: 'center', gap: 2, backgroundColor: on ? (n <= DEFECT_AT ? c.danger : c.primary) : c.surfaceMuted }}>
                <Text v="headline" style={{ color: on ? c.textOnPrimary : c.text }}>
                  {String(n)}
                </Text>
                <Text v="caption" numberOfLines={1} style={{ fontSize: 10, color: on ? c.textOnPrimary : c.textSecondary }}>
                  {name}
                </Text>
              </Pressable>
            )
          })}
        </View>
      ) : null}
      {sending ? <Segmented options={DELIVERY} value={delivery} onChange={setDelivery} /> : null}
      {!sending ? <Input value={text} onChange={setText} placeholder={placeholder} label={back ? 'What needs fixing' : 'Note'} autoFocus={back} /> : null}
      <Button label={moveLabel(o, target)} disabled={!ok} busy={busy} onPress={() => onSubmit({ score: score ?? undefined, reason: target.needs_reason || back ? text.trim() : undefined, note: !back && text.trim() ? text.trim() : undefined, delivery: sending ? delivery : undefined })} />
      <Button label="Not now" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}

function WaitSheet({ waits, busy, onClose, onSubmit }: { waits: Target[]; busy: boolean; onClose: () => void; onSubmit: (t: Target, x: Omit<MoveInput, 'to'>) => void }) {
  const { c } = useTheme()
  const [pick, setPick] = useState<Target | null>(waits.length === 1 ? waits[0]! : null)
  const [on, setOn] = useState<WaitsOn>(pick ? WAITS[pick.code]!.on : 'client')
  const [reason, setReason] = useState('')
  const choose = (t: Target) => {
    feel('pick')
    setPick(t)
    setOn(WAITS[t.code]!.on)
  }
  const ok = !!pick && (!pick.needs_reason || reason.trim().length > 2)
  return (
    <Sheet open onClose={onClose} title="Move to waiting" subtitle="The due clock stops while it waits.">
      <Card flush>
        {waits.map((t, i) => (
          <ListRow
            key={t.code}
            compact
            title={WAITS[t.code]!.label}
            subtitle={WAITS[t.code]!.hint}
            leading={<Icon name={pick?.code === t.code ? 'radio-button-on' : 'radio-button-off'} color={pick?.code === t.code ? c.accent : c.borderStrong} />}
            onPress={() => choose(t)}
            last={i === waits.length - 1}
          />
        ))}
      </Card>
      {pick ? (
        <>
          <Caption>Waits on</Caption>
          <Segmented options={WAITS_ON} value={on} onChange={setOn} />
          <Input value={reason} onChange={setReason} placeholder={pick.needs_reason ? 'What are you waiting for?' : 'What are you waiting for? (optional)'} label="Reason" />
        </>
      ) : null}
      <Button label={pick ? `Move to ${WAITS[pick.code]!.label}` : 'Pick a reason'} disabled={!ok} busy={busy} onPress={() => pick && onSubmit(pick, { reason: reason.trim() || undefined, waitingOn: on })} />
      <Button label="Not now" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}

export function ChargeSheet({ o, onClose }: { o: OrderDetail; onClose: () => void }) {
  const { c } = useTheme()
  const add = useAddCost()
  const [kind, setKind] = useState<CostInput['kind']>('county_copy')
  const [amount, setAmount] = useState('')
  const [payee, setPayee] = useState('')
  const [how, setHow] = useState<NonNullable<CostInput['paid_how']>>('company_card')
  const [what, setWhat] = useState('')
  const [receipt, setReceipt] = useState(false)
  const value = Number(amount.replace(/,/g, ''))
  const ok = value > 0 && (kind !== 'other' || what.trim().length > 2)
  const save = () =>
    add.mutate(
      { order: o, cost: { kind, amount: value.toFixed(2), payee: payee.trim() || null, paid_how: how, description: what.trim() || KINDS.find(([k]) => k === kind)![1], billable: true, has_receipt: receipt } },
      {
        onSuccess: () => {
          feel('done')
          onClose()
        },
        onError: (e) => Alert.alert('Charge not saved', e.message),
      },
    )
  return (
    <Sheet open onClose={onClose} title="Add a charge" subtitle={`Money spent on ${o.number}.`}>
      <Caption>Kind</Caption>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {KINDS.map(([k, label]) => {
          const on = kind === k
          return (
            <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => (feel('pick'), setKind(k))} style={{ height: 34, paddingHorizontal: space[3], borderRadius: radius.pill, justifyContent: 'center', backgroundColor: on ? c.primary : c.surfaceMuted }}>
              <Text v="footnote" style={{ fontWeight: '600', color: on ? c.textOnPrimary : c.text }}>
                {label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <Field label="Amount ($)" value={amount} onChange={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
        </View>
        <View style={{ flex: 1.4 }}>
          <Field label="Paid to" value={payee} onChange={setPayee} placeholder="County, abstractor" />
        </View>
      </View>
      <Caption>Paid how</Caption>
      <Segmented options={PAID_HOW} value={how} onChange={setHow} />
      <Field label={kind === 'other' ? 'What for' : 'What for (optional)'} value={what} onChange={setWhat} placeholder="Copy of the 2019 deed" />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: receipt }} onPress={() => (feel('pick'), setReceipt(!receipt))} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], paddingVertical: space[1] }}>
        <Icon name={receipt ? 'checkbox' : 'square-outline'} color={receipt ? c.accent : c.borderStrong} />
        <Text v="callout">I have a receipt</Text>
      </Pressable>
      <Button label="Save charge" disabled={!ok} busy={add.isPending} onPress={save} />
      <Button label="Not now" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}

type Open = { kind: 'move'; target: Target } | { kind: 'wait' } | { kind: 'charge' } | null

export function ActionBar({ o }: { o: OrderDetail }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { me } = useSession()
  const move = useMove()
  const start = useStart()
  const pause = usePause()
  const [more, setMore] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  const targets = o.viewer?.targets ?? []
  const waits = targets.filter((t) => isWaitCode(t.code))
  const moves = targets.filter((t) => !isWaitCode(t.code))
  const main = moves.find((t) => !goesBack(o.status, t))
  const backs = moves.filter((t) => t !== main)
  const stage = o.stages.find((s) => s.stage === o.status)
  const mine = !!stage && !!me && (stage.assignee_id === me.account_id || stage.assignee_name === me.name)
  const working = mine && stage?.status === 'in_progress'
  const mayStart = !!o.viewer?.may_start && !!stage && stage.status !== 'in_progress'
  const mayCharge = !!o.viewer?.may_add_charge
  const extras = backs.length + (waits.length ? 1 : 0) + (mayCharge ? 1 : 0) + (working ? 1 : 0)
  if (!main && !mayStart && !extras) {
    const why = Object.values(o.viewer?.refusals ?? {})[0]
    return why ? (
      <View style={{ paddingHorizontal: layout.gutter, paddingTop: space[3], paddingBottom: Math.max(insets.bottom, 12) + 4 + 68 + space[3], backgroundColor: c.background }}>
        <Text v="footnote" tone="muted">
          {why}
        </Text>
      </View>
    ) : null
  }
  const go = (t: Target, extra: Omit<MoveInput, 'to'> = {}) =>
    move.mutate(
      { order: o, input: { to: t.code, ...extra } },
      {
        onSuccess: () => {
          setOpen(null)
          feel(isWaitCode(t.code) ? 'careful' : 'done')
        },
        onError: (e) => Alert.alert('Not moved', e.message),
      },
    )
  const tapMain = (t: Target) => (isWaitCode(o.status) && !t.needs_reason && !t.needs_rating ? go(t) : setOpen({ kind: 'move', target: t }))
  const stop = () => stage && pause.mutate({ order: o, stage: stage.stage }, { onSuccess: () => feel('careful'), onError: (e) => Alert.alert('Not paused', e.message) })
  return (
    <View style={{ flexDirection: 'row', gap: space[2], paddingHorizontal: layout.gutter, paddingTop: space[3], paddingBottom: Math.max(insets.bottom, 12) + 4 + 68 + space[3], backgroundColor: c.background }}>
      {extras ? (
        <Pressable accessibilityRole="button" accessibilityLabel="More actions" onPress={() => setMore(true)} style={{ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="ellipsis-horizontal" color={c.text} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        {mayStart ? (
          <Button label={`Start ${statusLabel(o.status).toLowerCase()}`} icon="play" busy={start.isPending} onPress={() => start.mutate({ order: o, stage: stage!.stage }, { onSuccess: () => feel('press'), onError: (e) => Alert.alert('Not started', e.message) })} />
        ) : main ? (
          <Button label={moveLabel(o, main)} busy={move.isPending && !open} onPress={() => tapMain(main)} />
        ) : null}
      </View>
      {working ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Pause work" onPress={stop} disabled={pause.isPending} style={{ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: pause.isPending ? 0.5 : 1 }}>
          <Icon name="pause" color={c.text} />
        </Pressable>
      ) : null}
      <Sheet open={more} onClose={() => setMore(false)} title="More actions">
        <Card flush>
          {[
            ...backs.map((t) => ({ key: t.code, title: moveLabel(o, t), icon: 'return-up-back-outline' as const, run: () => setOpen({ kind: 'move', target: t }) })),
            ...(waits.length ? [{ key: 'wait', title: 'Move to waiting', icon: 'pause-circle-outline' as const, run: () => setOpen({ kind: 'wait' }) }] : []),
            ...(working ? [{ key: 'pause', title: 'Pause work', icon: 'pause-outline' as const, run: stop }] : []),
            ...(mayCharge ? [{ key: 'charge', title: 'Add a charge', icon: 'receipt-outline' as const, run: () => setOpen({ kind: 'charge' }) }] : []),
          ].map((r, i, a) => (
            <ListRow key={r.key} compact title={r.title} leading={<Icon name={r.icon} color={c.textSecondary} />} onPress={() => (setMore(false), r.run())} last={i === a.length - 1} />
          ))}
        </Card>
        <Button label="Not now" variant="ghost" onPress={() => setMore(false)} />
      </Sheet>
      <Linger>{open?.kind === 'move' ? <MoveSheet o={o} target={open.target} busy={move.isPending} onClose={() => setOpen(null)} onSubmit={(x) => go(open.target, x)} /> : null}</Linger>
      <Linger>{open?.kind === 'wait' ? <WaitSheet waits={waits} busy={move.isPending} onClose={() => setOpen(null)} onSubmit={(t, x) => go(t, x)} /> : null}</Linger>
      <Linger>{open?.kind === 'charge' ? <ChargeSheet o={o} onClose={() => setOpen(null)} /> : null}</Linger>
    </View>
  )
}
