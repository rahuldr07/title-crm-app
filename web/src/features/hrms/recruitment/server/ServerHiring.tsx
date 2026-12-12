import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Refusal } from '@/shared/lib/refusal'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useGo } from '@/shared/hooks/useGo'
import { hiringRefusal, useHiringBook } from '@/domain/recruitment/hiringBook'
import { useHiringWrites, useHiringWritesPending } from '@/domain/recruitment/useHiringServer'
import { EMPLOYMENT_LABEL, nextStage, PIPELINE, STAGE_LABEL, unreadNames, years } from '@/domain/recruitment/hiring.map'
import { HiringBoard } from '@/features/hrms/recruitment/HiringBoard'
import { HIRING_TABS, MAIN_TAB_NAME, hiringSearch, hiringTab, type HiringTab } from '@/features/hrms/recruitment/hiringTabs'
import { useVariant } from '@/shared/lib/appearance'
import type { WireCandidate } from '@/domain/recruitment/hiring.api'
import { fmtDate } from '@/shared/lib/format'
import { wallNow } from '@/shared/lib/clock'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { blockedBy } from '@/shared/lib/buttonProps'
import { CandidateModal, OpeningModal } from './ServerHiringForms'
import { outcomeKind, ServerCandidatePeek } from './ServerCandidatePeek'

const appliedAgo = (at: string) => {
  const days = Math.max(0, Math.floor((wallNow().getTime() - new Date(at).getTime()) / 86400000))
  return days ? `Applied ${days}d ago` : 'Applied today'
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const BOARD_STAGES = PIPELINE.filter((s) => s !== 'joined')

const moveRefusal = (c: WireCandidate, to: string): string | null => {
  const next = nextStage(c.stage)
  return to === next ? null : `Candidates move one stage at a time — the next stage for ${c.full_name} is ${next ? STAGE_LABEL[next] : 'none'}.`
}

export function ServerHiring() {
  const reference = useVariant() === 'reference'
  const book = useHiringBook()
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const search = useSearch({ from: '/hiring' })
  const tab = hiringTab(search.tab)
  const open = book.openings.filter((o) => o.status === 'open')
  const job = search.job ?? 'all'
  const active = job === 'all' || open.some((o) => o.id === job) ? job : 'all'
  const show = (t: HiringTab, j = active) => navigate({ to: '/hiring', search: hiringSearch(t, j), replace: true })
  const [peek, setPeek] = useState<string | null>(null)
  const done = (m: ToastSpec) => {
    closeModal()
    toast(m)
  }
  const manage = hiringRefusal(book, 'Changing hiring', 'manage', 'candidates')

  const live = book.candidates.filter((c) => !c.staff_member_id && c.stage !== 'joined' && c.stage !== 'rejected')
  const shown = live.filter((c) => active === 'all' || c.opening_id === active)
  const closed = book.candidates.filter((c) => c.staff_member_id || c.stage === 'joined' || c.stage === 'rejected')
  const seats = open.reduce((a, o) => a + Math.max(0, o.seats - o.filled), 0)
  const counts: Record<HiringTab, number> = { Candidates: live.length, Openings: book.openings.length, 'Joined and exited': closed.length }
  const opened = book.candidates.find((c) => c.id === peek)

  const close = (o: { id: string; title: string }) =>
    ask({
      intent: 'loss',
      title: `Close ${o.title}?`,
      body: 'Nobody new can be added to it and candidates cannot move on. Candidates already on it stay on record.',
      confirm: 'Close the opening',
      cancel: 'Keep it open',
      onConfirm: async () => {
        const out = await writes.close(o.id)
        if (out.error) throw new Refusal(out.error)
        toast({ title: 'Opening closed', rec: o.title })
      },
    })

  return (
    <>
      <PageHead
        title="Hiring"
        sub={reference ? `${plural(seats, 'position')} to fill` : `${plural(open.length, 'opening')} · ${plural(seats, 'seat')} to fill · ${plural(live.length, 'candidate')}`}
        actions={
          <Btn {...blockedBy(manage)} onClick={() => openModal({ title: 'Add a candidate', body: <CandidateModal onDone={done} /> })}>
            {reference ? '＋ Add a candidate' : 'Add a candidate'}
          </Btn>
        }
        more={[{ label: 'New opening', refused: manage, onSelect: () => openModal({ title: 'New opening', body: <OpeningModal onDone={done} /> }) }]}
        tabs={<Tabs id="hiring" tabs={HIRING_TABS.map((t): [HiringTab, number | null, string?] => { const shown = reference ? undefined : MAIN_TAB_NAME[t]; return shown ? [t, counts[t] || null, shown] : [t, counts[t] || null] })} value={tab} onChange={(t) => show(t)} />}
      />
      {book.unread.length ? (
        <Banner tone="danger" title="Part of recruitment could not be read from the server">
          Could not read: {unreadNames(book.unread)}. Reload to try again.
        </Banner>
      ) : null}
      <TabPanel id="hiring" index={HIRING_TABS.indexOf(tab)}>
        {tab === 'Candidates' ? (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Seg
                label="Opening"
                value={active}
                onChange={(j) => show('Candidates', j)}
                options={[['all', 'All', live.length] as const, ...open.map((o) => [o.id, o.title, live.filter((c) => c.opening_id === o.id).length] as const)]}
              />
              {active !== 'all' ? (
                <Btn variant="outline" onClick={() => show('Candidates', 'all')}>
                  Reset filters
                </Btn>
              ) : null}
            </div>
            {shown.length ? (
              <HiringBoard
                fill={false}
                label="Candidates by stage"
                columns={BOARD_STAGES.map((stage) => ({ key: stage, label: STAGE_LABEL[stage], empty: `Nobody at ${STAGE_LABEL[stage]}.` }))}
                items={shown}
                idOf={(c) => c.id}
                columnOf={(c) => c.stage}
                nameOf={(c) => c.full_name}
                canMove={(c, to) => manage ?? moveRefusal(c, to)}
                onMove={async (c) => (await writes.advance(c.id)).error}
                renderCard={(c) => (
                  <>
                    <LinkButton className="justify-start text-left font-semibold" label={`Open ${c.full_name}, ${years(c.experience_years)} yrs · ${c.source}`} onClick={() => setPeek(c.id)}>
                      {c.full_name}
                    </LinkButton>
                    <span className="text-13">
                      {years(c.experience_years)} yrs{c.source ? ` · ${c.source}` : ''}
                    </span>
                    <span className="text-13 text-ink2">{appliedAgo(c.applied_at)}</span>
                  </>
                )}
              />
            ) : (
              <Empty>{book.candidates.length ? `Nobody left on the board for this opening. See ${reference ? 'Joined and exited' : 'Joined and out'}.` : 'Nobody has applied yet.'}</Empty>
            )}
          </>
        ) : tab === 'Joined and exited' ? (
          <DataTable
            noun="candidates"
            mobile="cards"
            min={760}
            emptyText="Nobody has joined or been rejected yet. Open a card on the board to reject someone or mark them joined."
            cols={[{ l: 'Candidate', f: 2 }, { l: 'Outcome' }, { l: 'Opening', f: 2 }, { l: 'What happened', f: 3 }]}
            rows={closed.map((c) => ({
              id: c.id,
              onClick: () => setPeek(c.id),
              label: `Open ${c.full_name}`,
              c: [
                { v: c.full_name, s: `${years(c.experience_years)} yrs${c.source ? ` · ${c.source}` : ''}` },
                { v: c.staff_member_id ? 'Joined' : STAGE_LABEL[c.stage], chip: outcomeKind(c) },
                { v: c.opening_title },
                c.joined_at ? { v: `Joined ${fmtDate(new Date(c.joined_at))}` } : { v: c.rejected_reason ?? 'Rejected' },
              ],
            }))}
          />
        ) : (
          <DataTable
            noun="openings"
            mobile="cards"
            min={760}
            emptyText="No role is open. Use New opening in the ⋯ menu to start one."
            cols={[{ l: 'Opening', f: 2 }, { l: 'Filled' }, { l: 'On the board', num: true }, { l: 'Why', f: 3 }, { l: '', w: 110, f: 0, pin: 'end', sort: false }]}
            rows={book.openings.map((o) => ({
              id: o.id,
              ...(o.status === 'open' ? { onClick: () => show('Candidates', o.id), label: `Show the candidates for ${o.title}` } : {}),
              c: [
                { v: o.title, s: `${EMPLOYMENT_LABEL[o.employment_type]} · opened ${fmtDate(new Date(o.opened_at))}` },
                { v: `${o.filled} of ${o.seats}`, sort: o.filled },
                { v: live.filter((c) => c.opening_id === o.id).length },
                { v: o.reason },
                {
                  raw:
                    o.status === 'open' ? (
                      <Btn size="sm" variant="outline" {...blockedBy(manage)} busy={busy} onClick={() => close(o)}>
                        Close
                      </Btn>
                    ) : (
                      <Chip kind="n">Closed</Chip>
                    ),
                },
              ],
            }))}
          />
        )}
      </TabPanel>
      {opened ? <ServerCandidatePeek c={opened} onClose={() => setPeek(null)} /> : null}
    </>
  )
}
