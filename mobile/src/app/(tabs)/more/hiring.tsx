import { useState } from 'react'
import { Alert, View } from 'react-native'
import { useSession } from '@/auth/session'
import { STAGE_ORDER } from '@/data/business'
import { useCandidates, useMoveCandidate, useOpenings } from '@/data/hooks'
import type { Candidate, CandidateStage } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { ago, day } from '@/ui/format'
import { Avatar, Button, Card, EmptyState, Failed, KeyValue, Legend, ListRow, Loading, Meter, Note, Pill, Screen, SectionHeader, Segmented, Segments, Sheet, Text } from '@/ui/kit'

const STAGE: Record<CandidateStage, string> = {
  applied: 'Applied',
  screened: 'Screened',
  interview: 'Interview',
  offer: 'Offer made',
  verification: 'Checks',
  joined: 'Joined',
  rejected: 'Not going ahead',
}

const NEXT_LABEL: Partial<Record<CandidateStage, string>> = {
  applied: 'Mark as screened',
  screened: 'Move to interview',
  interview: 'Make an offer',
  offer: 'Start checks',
  verification: 'Mark as joined',
}

export default function Hiring() {
  const { c } = useTheme()
  const { has } = useSession()
  const op = useOpenings()
  const cand = useCandidates()
  const move = useMoveCandidate()
  const [tab, setTab] = useState<'pipeline' | 'openings'>('pipeline')
  const [open, setOpen] = useState<Candidate | null>(null)
  const list = cand.data ?? []
  const live = list.filter((x) => x.stage !== 'rejected' && x.stage !== 'joined')
  const colors: Record<string, string> = { applied: c.borderStrong, screened: c.textMuted, interview: c.accent, offer: c.warning, verification: c.success }
  const parts = STAGE_ORDER.slice(0, 5).map((s) => ({ label: STAGE[s], value: live.filter((x) => x.stage === s).length, color: colors[s]! }))
  const manage = has('recruitment.manage')
  const current = open ? (list.find((x) => x.id === open.id) ?? open) : null
  const act = (reject?: string) => {
    if (!current) return
    move.mutate({ id: current.id, reject }, { onSuccess: () => setOpen(null), onError: (e) => Alert.alert('Could not save', e instanceof Error ? e.message : String(e)) })
  }
  const refresh = () => void Promise.all([op.refetch(), cand.refetch()])
  return (
    <Screen refreshing={cand.isRefetching} onRefresh={refresh}>
      <Segmented
        options={[
          ['pipeline', `People ${live.length}`],
          ['openings', `Openings ${(op.data ?? []).filter((o) => o.status === 'open').length}`],
        ]}
        value={tab}
        onChange={setTab}
      />
      {cand.isPending || op.isPending ? (
        <Loading />
      ) : cand.error || op.error ? (
        <Failed error={cand.error ?? op.error} onRetry={refresh} />
      ) : tab === 'pipeline' ? (
        <>
          <Card style={{ gap: space[3], marginTop: space[4] }}>
            <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
              {live.length} people in progress
            </Text>
            <Segments parts={parts} height={10} />
            <Legend items={parts} />
          </Card>
          {(['verification', 'offer', 'interview', 'screened', 'applied', 'joined', 'rejected'] as const).map((s) => {
              const rows = list.filter((x) => x.stage === s)
              if (!rows.length) return null
              return (
                <View key={s}>
                  <SectionHeader label={STAGE[s]} count={rows.length} />
                  <Card flush>
                    {rows.map((x, i) => (
                      <ListRow key={x.id} title={x.full_name} subtitle={`${x.opening_title} · ${Number(x.experience_years) ? `${x.experience_years} yr${Number(x.experience_years) === 1 ? '' : 's'}` : 'Fresher'} · ${x.source}`} leading={<Avatar name={x.full_name} size={40} />} trailing={<Text v="footnote" tone="muted">{ago(x.stage_since)}</Text>} chevron onPress={() => setOpen(x)} last={i === rows.length - 1} />
                    ))}
                  </Card>
                </View>
              )
            })}
        </>
      ) : (
        <View style={{ gap: layout.cardGap, marginTop: space[4] }}>
          {(op.data ?? []).map((o) => {
            const people = list.filter((x) => x.opening_id === o.id && x.stage !== 'rejected' && x.stage !== 'joined').length
            return (
              <Card key={o.id} style={{ gap: space[3] }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                  <View style={{ flex: 1 }}>
                    <Text v="headline">{o.title}</Text>
                    <Text v="footnote" tone="muted">
                      {o.employment_type.replace('_', ' ')} · opened {day(o.opened_at)}
                    </Text>
                  </View>
                  <Pill label={o.status === 'open' ? 'Open' : 'Filled'} tone={o.status === 'open' ? 'warning' : 'success'} dot />
                </View>
                <Meter value={o.filled} max={o.seats} tone={o.status === 'open' ? c.accent : c.success} />
                <View style={{ flexDirection: 'row' }}>
                  <Text v="footnote" tone="secondary" style={{ flex: 1 }}>
                    {o.filled} of {o.seats} filled
                  </Text>
                  <Text v="footnote" tone="secondary">
                    {people} in progress
                  </Text>
                </View>
                {o.reason ? (
                  <Text v="footnote" tone="muted">
                    {o.reason}
                  </Text>
                ) : null}
              </Card>
            )
          })}
          {!op.data?.length ? <EmptyState icon="person-add-outline" title="No openings" text="Openings show here once HR adds one on the web." /> : null}
        </View>
      )}
      <Sheet open={!!current} onClose={() => setOpen(null)} title={current?.full_name ?? ''} subtitle={current ? `${current.opening_title} · ${STAGE[current.stage]}` : undefined}>
        {current?.note ? <Note text={current.note} /> : null}
        {current?.rejected_reason ? <Note title="Why not" text={current.rejected_reason} /> : null}
        {current ? (
          <Card flush>
            <KeyValue label="Experience" value={Number(current.experience_years) ? `${current.experience_years} years` : 'Fresher'} />
            <KeyValue label="Came from" value={current.source} />
            <KeyValue label="Applied" value={day(current.applied_at)} />
            <KeyValue label="In this step since" value={day(current.stage_since)} last />
          </Card>
        ) : null}
        {manage && current && NEXT_LABEL[current.stage] ? (
          <View style={{ gap: space[2] }}>
            <Button label={NEXT_LABEL[current.stage]!} icon="arrow-forward" busy={move.isPending} onPress={() => act()} />
            <Button
              label="Not going ahead"
              variant="dangerQuiet"
              disabled={move.isPending}
              onPress={() =>
                Alert.alert(`Stop ${current.full_name}'s application?`, 'They move to Not going ahead. You can reopen it on the web.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Stop', style: 'destructive', onPress: () => act('Not a fit for this role') },
                ])
              }
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  )
}
