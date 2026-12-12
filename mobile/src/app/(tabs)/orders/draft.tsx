import * as Haptics from 'expo-haptics'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, View } from 'react-native'
import { useSession } from '@/auth/session'
import { useApplyDraft, useChangeDraft, useCreateFromDraft, useDismissDraft, useDraft, useIntakeNames, useReopenDraft } from '@/data/hooks'
import type { DraftDetail } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { ago, clock, day } from '@/ui/format'
import { change, chipOf, GROUPS, isProblem, problemsOf, rowsOf, size, STATE, TYPABLE, type FieldRow } from '@/ui/intake'
import { Banner, Button, Card, Failed, Field, Icon, ListRow, Loading, Pill, Screen, SectionHeader, Sheet, Text } from '@/ui/kit'

export default function DraftScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const q = useDraft(id)
  return (
    <>
      <Stack.Screen options={{ title: q.data ? (q.data.message.from_name ?? 'Email') : 'Email' }} />
      {q.isPending ? (
        <Screen>
          <Loading />
        </Screen>
      ) : q.error ? (
        <Screen>
          <Failed error={q.error} onRetry={() => void q.refetch()} />
        </Screen>
      ) : (
        <Body d={q.data} refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />
      )}
    </>
  )
}

function Body({ d, refreshing, onRefresh }: { d: DraftDetail; refreshing: boolean; onRefresh: () => void }) {
  const { c } = useTheme()
  const { has } = useSession()
  const manage = has('intake.manage')
  const creates = has('orders.create')
  const names = useIntakeNames()
  const rows = rowsOf(d, names.data ?? { clients: {}, products: {}, counties: {} })
  const problems = problemsOf(rows)
  const chip = chipOf(d)
  const [field, setField] = useState<FieldRow | null>(null)
  const [dismissing, setDismissing] = useState(false)
  const [showEmail, setShowEmail] = useState(false)
  const create = useCreateFromDraft(d.id)
  const apply = useApplyDraft(d.id)
  const reopen = useReopenDraft(d.id)
  const open = d.status === 'ready' || d.status === 'needs_review'
  const reading = d.reading === 'reading'
  const made = (o: { id: string; number: string }) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    Alert.alert(`Order ${o.number} created`, 'The form and email are saved on it.', [
      { text: 'Back to inbox', style: 'cancel', onPress: () => router.back() },
      { text: 'Open order', onPress: () => router.replace(`/orders/${o.id}`) },
    ])
  }
  const doCreate = (dup: boolean) => create.mutate(dup, { onSuccess: made, onError: (e) => Alert.alert('Not created', e.message) })
  const askNew = () =>
    Alert.alert(`Make a new order anyway?`, `${d.duplicate_of_order_number} looks like the same property. A second order means the work is done twice.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Create new order', onPress: () => doCreate(true) },
    ])
  const doApply = () =>
    apply.mutate(
      { status: d.duplicate_of_order_status ?? '', version: d.duplicate_of_order_version ?? 0 },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          Alert.alert(`${d.duplicate_of_order_number} updated`, 'The new email and files are saved on it.')
        },
        onError: (e) => Alert.alert('Not updated', e.message),
      },
    )
  const blocked = reading ? 'Still reading the files. This takes a minute.' : !creates ? 'You can look, but creating orders is not part of your role.' : problems.length ? `Check the ${problems.length === 1 ? 'field' : `${problems.length} fields`} marked above first.` : null
  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Card hero style={{ gap: space[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Pill label={chip.text} tone={chip.tone} dot />
          {d.tier !== 'standard' ? <Pill label={d.tier === 'rush' ? 'Rush' : 'Priority'} tone={d.tier === 'rush' ? 'danger' : 'warning'} /> : null}
        </View>
        <Text v="title">{d.message.subject}</Text>
        <Text v="subhead" tone="secondary">
          {d.message.from_name ? `${d.message.from_name} · ` : ''}
          {d.message.from_address}
        </Text>
        <Text v="footnote" tone="muted">
          Came in {ago(d.message.received_at)}, {day(d.message.received_at)} {clock(d.message.received_at)}
        </Text>
        {d.message.attachments.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[1] }}>
            {d.message.attachments.map((a) => (
              <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space[3], height: 32, borderRadius: 16, backgroundColor: c.surfaceMuted }}>
                <Icon name="document-attach-outline" size={15} color={c.textSecondary} />
                <Text v="footnote" numberOfLines={1}>
                  {a.filename} · {size(a.size)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <View style={{ gap: layout.cardGap, marginTop: layout.cardGap }}>
        {reading ? <Banner tone="info" icon="hourglass-outline" text="Still reading the attached files. The fields fill in as they are read." /> : null}
        {d.status === 'created' ? <Banner tone="success" icon="checkmark-circle-outline" text={d.applied ? `This email was added to ${d.order_number}.` : `Order ${d.order_number} was made from this email.`} onPress={d.order_id ? () => router.push(`/orders/${d.order_id}`) : undefined} /> : null}
        {d.status === 'dismissed' ? <Banner tone="info" icon="archive-outline" text={`Not an order: ${d.dismiss_reason ?? 'no reason given'}`} /> : null}
        {open && d.duplicate_of_order_number ? <Banner tone="warning" icon="copy-outline" text={`This looks like ${d.duplicate_of_order_number}, which came in ${d.duplicate_of_order_created_at ? day(d.duplicate_of_order_created_at) : 'earlier'}. You can add this email to it instead of making a new order.`} /> : null}
      </View>

      {GROUPS.map((g) => (
        <View key={g.title}>
          <SectionHeader label={g.title} />
          <Card flush>
            {rows
              .filter((r) => g.keys.includes(r.key))
              .map((r, i, a) => (
                <FieldLine key={r.key} row={r} last={i === a.length - 1} onPress={open && manage && (isProblem(r.state) || TYPABLE[r.key]) ? () => setField(r) : undefined} />
              ))}
          </Card>
        </View>
      ))}
      {rows.some((r) => r.key === 'legal') ? (
        <View>
          <SectionHeader label="Legal" />
          <Card flush>
            {rows
              .filter((r) => r.key === 'legal')
              .map((r) => (
                <FieldLine key={r.key} row={r} last onPress={open && manage ? () => setField(r) : undefined} />
              ))}
          </Card>
        </View>
      ) : null}

      {d.instructions.length ? (
        <View>
          <SectionHeader label="Instructions" />
          <Card style={{ gap: space[3] }}>
            {d.instructions.map((x, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Text v="callout">{x.text}</Text>
                {x.only_in_email ? (
                  <Text v="footnote" tone="warning">
                    Only in the email, not on the form
                  </Text>
                ) : null}
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <SectionHeader label="Email" />
      <Card style={{ gap: space[2] }}>
        <Text v="callout" numberOfLines={showEmail ? undefined : 4}>
          {d.text_body}
        </Text>
        <Button label={showEmail ? 'Show less' : 'Show the whole email'} variant="ghost" size="sm" onPress={() => setShowEmail((s) => !s)} style={{ alignSelf: 'flex-start' }} />
      </Card>

      <View style={{ gap: space[3], marginTop: space[6] }}>
        {open ? (
          <>
            {d.duplicate_of_order_number && manage ? <Button label={`Add to ${d.duplicate_of_order_number}`} icon="git-merge-outline" busy={apply.isPending} onPress={doApply} /> : null}
            <Button
              label={d.duplicate_of_order_number ? 'Create a new order anyway' : 'Create order'}
              icon="add-circle-outline"
              variant={d.duplicate_of_order_number ? 'secondary' : 'primary'}
              busy={create.isPending}
              disabled={!!blocked}
              reason={blocked}
              onPress={() => (d.duplicate_of_order_number ? askNew() : doCreate(false))}
            />
            {manage ? <Button label="Not an order" variant="ghost" onPress={() => setDismissing(true)} /> : null}
          </>
        ) : d.status === 'dismissed' && manage ? (
          <Button label="Bring it back" icon="arrow-undo-outline" variant="secondary" busy={reopen.isPending} onPress={() => reopen.mutate(undefined, { onError: (e) => Alert.alert('Not brought back', e.message) })} />
        ) : d.status === 'created' && d.order_id ? (
          <Button label={`Open ${d.order_number}`} variant="secondary" onPress={() => router.push(`/orders/${d.order_id}`)} />
        ) : null}
      </View>

      {field ? <FieldSheet key={field.key} draftId={d.id} row={field} onClose={() => setField(null)} /> : null}
      <DismissSheet draftId={d.id} open={dismissing} onClose={() => setDismissing(false)} />
    </Screen>
  )
}

function FieldLine({ row, last, onPress }: { row: FieldRow; last: boolean; onPress?: () => void }) {
  const { c } = useTheme()
  const st = STATE[row.state]
  const bad = isProblem(row.state)
  return (
    <ListRow
      title={row.value ?? (bad ? 'Not found' : '—')}
      subtitle={row.label}
      leading={<View style={{ width: 4, alignSelf: 'stretch', marginVertical: space[3], borderRadius: 2, backgroundColor: bad ? (st?.tone === 'danger' ? c.danger : c.warning) : 'transparent' }} />}
      trailing={st && row.state !== 'read' ? <Pill label={st.label} tone={st.tone} /> : undefined}
      chevron={!!onPress}
      onPress={onPress}
      last={last}
    />
  )
}

function FieldSheet({ draftId, row, onClose }: { draftId: string; row: FieldRow; onClose: () => void }) {
  const save = useChangeDraft(draftId)
  const [text, setText] = useState(row.value ?? '')
  const typable = TYPABLE[row.key]
  const send = (c: Parameters<typeof change>[0]) => save.mutate(change(c), { onSuccess: onClose, onError: (e) => Alert.alert('Not saved', e.message) })
  const hint = row.state === 'conflict' ? 'The form and the email say different things. Pick the right one.' : row.state === 'missing' ? 'This was not found in the email or the form.' : row.state === 'unsure' ? 'This was hard to be sure about. Check it against the form.' : row.state === 'unreadable' ? 'This part of the file could not be read.' : undefined
  return (
    <Sheet open onClose={onClose} title={row.label} subtitle={hint}>
      {row.quote ? (
        <Card tinted style={{ gap: 2 }}>
          <Text v="footnote" tone="muted">
            What it says
          </Text>
          <Text v="callout">“{row.quote}”</Text>
        </Card>
      ) : null}
      {row.options.length ? (
        <Card flush>
          {row.options.map((o, i, a) => (
            <ListRow key={i} title={o.text} subtitle={o.from === 'form' ? 'From the form' : o.from === 'email' ? 'From the email' : 'From another file'} chevron onPress={() => send(o.change)} last={i === a.length - 1} />
          ))}
        </Card>
      ) : null}
      {typable ? (
        <View style={{ gap: space[3] }}>
          <Field label={row.value ? 'Correct it' : 'Type it in'} value={text} onChange={setText} />
          <Button label="Save" disabled={!text.trim() || text.trim() === row.value} busy={save.isPending} onPress={() => send({ [typable]: text.trim() })} />
        </View>
      ) : null}
      {row.state === 'unsure' && row.wire ? <Button label="It looks right" variant="secondary" busy={save.isPending} onPress={() => send({ confirm: [row.wire!] })} /> : null}
      {(row.state === 'missing' || row.state === 'unreadable') && row.wire ? <Button label="Leave it for the searcher" variant="secondary" busy={save.isPending} onPress={() => send({ leave_for_searcher: [row.wire!] })} /> : null}
      <Button label="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}

function DismissSheet({ draftId, open, onClose }: { draftId: string; open: boolean; onClose: () => void }) {
  const dismiss = useDismissDraft(draftId)
  const [reason, setReason] = useState('')
  return (
    <Sheet open={open} onClose={onClose} title="Not an order?" subtitle="It moves to Dismissed, and you can bring it back later.">
      <Field label="Why it is not an order" value={reason} onChange={setReason} placeholder="For example, a statement or a question" />
      <Button
        label="Dismiss"
        variant="danger"
        disabled={!reason.trim()}
        busy={dismiss.isPending}
        onPress={() =>
          dismiss.mutate(reason.trim(), {
            onSuccess: () => {
              setReason('')
              onClose()
              router.back()
            },
            onError: (e) => Alert.alert('Not dismissed', e.message),
          })
        }
      />
      <Button label="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  )
}
