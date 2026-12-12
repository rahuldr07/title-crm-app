import { useId, useState, type ReactNode } from 'react'
import { ActivityFeed, Composer, type FeedEntry } from '@/shared/ui/ActivityFeed'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Switch } from '@/shared/ui/Controls'
import { KeyValues } from '@/shared/ui/DetailList'
import { Fault } from '@/shared/ui/Fault'
import { Field } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import type { RowAction } from '@/shared/ui/RowActions'
import { Seg } from '@/shared/ui/Seg'
import { Why } from '@/shared/ui/Why'
import { blockedBy } from '@/shared/lib/buttonProps'

export interface ProspectWrites {
  note: (kind: string, text: string) => Promise<string | null>
  stage: (to: string) => Promise<string | null>
  win: () => void
  lose: () => void
  flag: (on: boolean) => Promise<string | null>
}

export interface ProspectFacts {
  name: string
  sub: string
  stage: string
  stages: readonly (readonly [string, string])[]
  state: 'open' | 'lost' | 'client'
  lost: string | null
  client: (() => void) | null
  last: string
  deal: string | null
  flagged: boolean
  clockDays: number | null
  quiet: number | null
  kinds: readonly (readonly [string, string])[] | null
  feed: FeedEntry[]
  refused: string | null
  winRefused: string | null
  more: RowAction[]
  contacts: ReactNode
  reopen?: (() => Promise<string | null>) | undefined
  fault?: string | null
}

export function ProspectBody({ facts: f, writes }: { facts: ProspectFacts; writes: ProspectWrites }) {
  const [kind, setKind] = useState(f.kinds?.[0]?.[0] ?? 'note')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const whyFlag = useId()
  const run = async (work: () => Promise<string | null>) => {
    if (busy) return
    setBusy(true)
    try {
      setFault(await work())
    } finally {
      setBusy(false)
    }
  }
  const open = f.state === 'open'

  return (
    <>
      <PageHead
        title={f.name}
        sub={f.sub}
        actions={
          open ? (
            <>
              <Btn variant="outline" {...blockedBy(f.refused)} onClick={writes.lose}>
                Mark lost
              </Btn>
              <Btn {...blockedBy(f.winRefused)} onClick={writes.win}>
                Make a client
              </Btn>
            </>
          ) : undefined
        }
        more={f.more}
      />
      {open ? (
        <div className="mb-(--stack) grid min-w-0 gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <Seg label="Stage" value={f.stages.some(([k]) => k === f.stage) ? f.stage : ''} onChange={(to) => void run(() => writes.stage(to))} options={f.stages} />
            <span className="text-sm text-ink2">› Make a client or Mark lost</span>
          </div>
          {open && f.quiet !== null ? (
            <p className="m-0 text-sm text-warning-text">
              Gone quiet: last contact {f.quiet} days ago.{f.clockDays ? ` Add a note to restart the ${f.clockDays}-day clock.` : ''}
            </p>
          ) : null}
        </div>
      ) : null}
      <Fault text={fault ?? f.fault ?? null} />
      {f.state === 'client' ? (
        <Banner
          tone="success"
          title={`${f.name} is a client`}
          action={
            f.client ? (
              <Btn variant="outline" size="sm" onClick={f.client}>
                Open the client page
              </Btn>
            ) : undefined
          }
        >
          Its contacts and activity stay here.
        </Banner>
      ) : f.state === 'lost' ? (
        <Banner
          tone="info"
          title="Marked lost"
          action={
            f.reopen ? (
              <Btn variant="outline" size="sm" busy={busy} {...blockedBy(f.refused)} onClick={() => f.reopen && void run(f.reopen)}>
                Reopen as a prospect
              </Btn>
            ) : undefined
          }
        >
          {f.lost ? f.lost.replace(/[^.!?]$/, '$&.') : 'No reason was recorded.'}
        </Banner>
      ) : null}

      <div className="grid items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0" aria-labelledby="pr-activity">
          <SectionHead id="pr-activity">Activity</SectionHead>
          <Card padded>
            {f.kinds ? (
              <div className="mb-3">
                <Seg label="Kind of contact" value={kind} onChange={setKind} options={f.kinds} />
              </div>
            ) : null}
            <Composer
              label="What happened"
              placeholder="For example: they want a price for Two Owner Search"
              send="Add to activity"
              onSend={(text) => (f.refused ? Promise.resolve(f.refused) : writes.note(kind, text))}
            />
            {f.clockDays ? <Note top={8}>Adding one restarts the {f.clockDays}-day follow-up clock.</Note> : null}
          </Card>
          <div className="mt-4">
            <ActivityFeed label={`Activity on ${f.name}`} entries={f.feed} empty="Nothing has been added yet." />
          </div>
        </section>
        <aside className="grid gap-4 min-[1081px]:mt-16">
          <Card padded>
            <h2 className="tf-heading mb-3">Where it stands</h2>
            <KeyValues rows={[['Last contact', f.last], ...(f.deal ? ([['Deal value', <span className="font-mono tabular-nums">{f.deal}</span>]] as [ReactNode, ReactNode][]) : [])]} />
            {open ? (
              <>
                <Field layout="wrap" className="mt-4 flex items-center justify-between gap-3" label={<span><b>Flag for follow-up</b><span className="block text-13 text-ink2">Shows in the Needs follow-up view.</span></span>}>
                  <Switch field checked={f.flagged} disabled={!!f.refused} describedBy={f.refused ? whyFlag : undefined} onChange={(on) => void run(() => writes.flag(on))} />
                </Field>
                {f.refused ? <Why id={whyFlag}>{f.refused}</Why> : null}
              </>
            ) : null}
          </Card>
          {f.contacts}
        </aside>
      </div>
    </>
  )
}
