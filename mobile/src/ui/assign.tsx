import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useAssign, useCapacity } from '@/data/hooks'
import { NeedsConfirm } from '@/data/problem'
import type { CapacityRow, Stage } from '@/data/types'
import { space, useTheme } from '@/theme'
import { Avatar, Banner, Button, Card, Failed, ListRow, Loading, Meter, Pill, Sheet, Text } from '@/ui/kit'

export type AssignTarget = { orderId: string; stage: Stage; number: string; holderId: string | null | undefined; holderName: string | null }

const STAGE: Record<string, string> = { search: 'Search', search_qc: 'Search QC', typing: 'Typing', typing_qc: 'Typing QC', rts: 'Ready to send' }

export const stageName = (s: string) => STAGE[s] ?? s

export function roomOf(p: CapacityRow): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (p.away) return { label: 'On leave', tone: 'neutral' }
  if (!p.available) return { label: 'Not in', tone: 'neutral' }
  if (p.room <= 0) return { label: 'Full', tone: 'danger' }
  if (p.room <= 2) return { label: `Room for ${p.room}`, tone: 'warning' }
  return { label: `Room for ${p.room}`, tone: 'success' }
}

export const byRoom = (a: CapacityRow, b: CapacityRow) => Number(b.available && !b.away) - Number(a.available && !a.away) || b.room - a.room || a.name.localeCompare(b.name)

export function AssignSheet({ target, onClose, onDone }: { target: AssignTarget | null; onClose: () => void; onDone?: (name: string) => void }) {
  const { c } = useTheme()
  const cap = useCapacity(!!target)
  const assign = useAssign()
  const [ask, setAsk] = useState<{ person: CapacityRow; text: string; confirm: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const people = [...(cap.data?.people ?? [])].sort(byRoom)
  const close = () => {
    setAsk(null)
    setError(null)
    onClose()
  }
  const give = (person: CapacityRow, confirm: string[]) => {
    if (!target) return
    setError(null)
    assign.mutate(
      { orderId: target.orderId, stage: target.stage, input: { staff_member_id: person.staff_member_id, expected_assignee_id: target.holderId, confirm } },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          setAsk(null)
          onDone?.(person.name)
          close()
        },
        onError: (e) => {
          if (e instanceof NeedsConfirm) setAsk({ person, text: e.message, confirm: [...confirm, ...e.confirm] })
          else setError(e.message)
        },
      },
    )
  }
  return (
    <Sheet open={!!target} onClose={close} title={target ? `Give ${target.number} to` : ''} subtitle={target ? `${stageName(target.stage)}${target.holderName ? ` · ${target.holderName} has it now` : ' · nobody has it yet'}` : undefined}>
      {ask ? (
        <View style={{ gap: space[3] }}>
          <Banner tone="warning" icon="alert-circle-outline" text={ask.text} />
          <Button label={`Give it to ${ask.person.name} anyway`} busy={assign.isPending} onPress={() => give(ask.person, ask.confirm)} />
          <Button label="Pick someone else" variant="ghost" onPress={() => setAsk(null)} />
        </View>
      ) : cap.isPending ? (
        <Loading />
      ) : cap.error ? (
        <Failed error={cap.error} onRetry={() => void cap.refetch()} />
      ) : (
        <>
          {error ? <Banner tone="danger" text={error} /> : null}
          <ScrollView style={{ maxHeight: 420 }}>
            <Card flush>
              {people.map((p, i, a) => {
                const room = roomOf(p)
                const now = p.staff_member_id === target?.holderId
                return (
                  <ListRow
                    key={p.staff_member_id}
                    title={now ? `${p.name} (has it)` : p.name}
                    subtitle={`${p.departments.join(', ') || 'No team'} · ${p.load} of ${p.target} today`}
                    leading={<Avatar name={p.name} size={36} />}
                    trailing={<Pill label={room.label} tone={room.tone} />}
                    onPress={now || assign.isPending ? undefined : () => give(p, [])}
                    last={i === a.length - 1}
                  />
                )
              })}
            </Card>
          </ScrollView>
          <Text v="footnote" tone="muted">
            People with the most room are at the top. You can still pick someone who is full or away.
          </Text>
          {assign.isPending ? <Meter value={1} max={1} tone={c.accent} height={3} /> : null}
        </>
      )}
    </Sheet>
  )
}
