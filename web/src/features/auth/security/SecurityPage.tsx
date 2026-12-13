import { Refusal } from '@/shared/lib/refusal'
import { TwoStepSection } from './twoStep/TwoStepSection'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { Card, CardHead } from '@/shared/ui/Card'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import {
  cursorOf,
  fetchHistory,
  fetchSessions,
  requestPasswordReset,
  revokeSession,
  signOutEverywhere,
  signOutOthers,
  type Cursor,
  type Session,
} from '@/domain/auth/auth.api'
import { eventName, eventTone, methodName, sessionState } from '@/domain/auth/security'
import { istInstant } from '@/shared/lib/ist'
import { AppError } from '@/shared/lib/errors'
import { blockedBy } from '@/shared/lib/buttonProps'

const ended = (error: unknown) => (error instanceof AppError ? error.message : 'That did not work. Try again.')

function Devices() {
  const queryClient = useQueryClient()
  const { account } = useSession()
  const { toast } = useUi()
  const sessions = useQuery({ queryKey: ['auth', 'sessions', account?.account_id, account?.tenant_id], queryFn: fetchSessions })
  const [busy, setBusy] = useState<string | null>(null)

  const run = async (key: string, work: () => Promise<unknown>, done: string) => {
    setBusy(key)
    try {
      await work()
      toast(done)
      await queryClient.invalidateQueries({ queryKey: ['auth'] })
    } catch (error) {
      toast(ended(error))
    } finally {
      setBusy(null)
    }
  }

  const rows: DataRow[] = (sessions.data ?? []).map((s: Session) => {
    const state = sessionState(s)
    return {
      id: s.id,
      c: [
        { v: s.device, s: methodName(s.method) },
        { v: state.text, tone: state.tone },
        { v: s.ip_address ?? 'Unknown', mono: true },
        { v: istInstant(s.created_at), sort: s.created_at },
        { v: istInstant(s.last_seen_at), sort: s.last_seen_at },
        { v: s.remember ? 'Until ' + istInstant(s.expires_at) : 'Until the browser closes', small: true },
        {
          raw: s.current ? (
            <Chip kind="b">You are here</Chip>
          ) : (
            <Btn size="sm" variant="outline" aria-label={`Sign out ${s.device}`} busy={busy === s.id} {...blockedBy(busy !== null && busy !== s.id && 'Another action is running.')} onClick={() => void run(s.id, () => revokeSession(s.id), `Signed out ${s.device}.`)}>
              Sign out
            </Btn>
          ),
          sort: '',
        },
      ],
    }
  })

  const others = (sessions.data ?? []).filter((s) => !s.current).length

  return (
    <Card>
      <CardHead
        title={`Where you’re signed in${sessions.data ? ` · ${sessions.data.length}` : ''}`}
        actions={
          <Btn size="sm" variant="outline" busy={busy === 'others'} {...blockedBy(!others && 'No other device is signed in.', busy !== null && busy !== 'others' && 'Another action is running.')} onClick={() => void run('others', signOutOthers, `Signed out ${others} other device${others === 1 ? '' : 's'}.`)}>
            Sign out other devices
          </Btn>
        }
      />
      <DataTable
        frame={false}
        loading={sessions.isPending}
        cols={[
          { l: 'Device', f: 2 },
          { l: 'Status' },
          { l: 'Address' },
          { l: 'Signed in' },
          { l: 'Last active' },
          { l: 'Stays signed in', f: 1.4 },
          { l: '', sort: false },
        ]}
        rows={rows}
        emptyText={sessions.isError ? ended(sessions.error) : 'No sessions are open. Sign in again to see this device here.'}
      />
      <Note className="px-5 pb-4" top={12}>
        Up to 5 devices; a sixth ends the oldest. Locks after 30 minutes away, ends after 24 hours. Times in IST.
      </Note>
    </Card>
  )
}

function History() {
  const [pages, setPages] = useState<(Cursor | undefined)[]>([undefined])
  const at = pages[pages.length - 1]
  const { account } = useSession()
  const history = useQuery({ queryKey: ['auth', 'history', account?.account_id, account?.tenant_id, at?.before_id ?? 'first'], queryFn: () => fetchHistory(at) })
  const next = history.data ? cursorOf(history.data) : null

  const rows: DataRow[] = (history.data?.events ?? []).map((e) => ({
    id: e.id,
    c: [
      { v: istInstant(e.at), sort: e.at },
      { v: eventName(e), tone: eventTone(e) },
      { v: e.device ?? 'Unknown' },
      { v: e.ip_address ?? 'Unknown', mono: true },
    ],
  }))

  return (
    <Card>
      <CardHead
        title="Last 90 days"
        actions={
          <>
            <Btn size="sm" variant="outline" disabled={pages.length < 2} why="You are on the first page." onClick={() => setPages((p) => p.slice(0, -1))}>
              Newer
            </Btn>
            <Btn size="sm" variant="outline" disabled={!next} why="This is the last page." onClick={() => next && setPages((p) => [...p, next])}>
              Older
            </Btn>
          </>
        }
      />
      <DataTable
        frame={false}
        loading={history.isPending}
        cols={[{ l: 'When (IST)' }, { l: 'What happened', f: 2.2 }, { l: 'Device', f: 1.4 }, { l: 'Address' }]}
        rows={rows}
        emptyText={history.isError ? ended(history.error) : 'Nothing in the last 90 days.'}
      />
      <Note className="px-5 pb-4" top={12}>Something here you do not recognise? Press “Sign out everywhere”, then change your password.</Note>
    </Card>
  )
}

export default function SecurityPage() {
  const { account, can, signOut } = useSession()
  const navigate = useGo()
  const { toast } = useUi()
  const ask = useConfirm()
  const [sending, setSending] = useState(false)
  const held = account?.capabilities ?? []
  const company = can('people') || ['audit.view', 'privacy.request', 'privacy.requests.manage', 'auth.support_access.manage'].some((k) => held.includes(k))

  if (!account) {
    return (
      <>
        <PageHead title="Security" sub="Where you are signed in, and every sign-in for the last 90 days. Only you see this page." />
        <Note margin={0}>This demo session did not come through the sign-in service, so nothing is recorded for it.</Note>
        <section aria-label="Two-step sign-in">
          <TwoStepSection />
        </section>
        <section aria-labelledby="sec-devices">
          <SectionHead id="sec-devices">My devices</SectionHead>
          <Card>
            <Empty>No devices are recorded for a demo session.</Empty>
          </Card>
        </section>
        <section aria-labelledby="sec-history">
          <SectionHead id="sec-history">My sign-in history</SectionHead>
          <Card>
            <Empty>No sign-ins are recorded for a demo session.</Empty>
          </Card>
        </section>
      </>
    )
  }

  const reset = async () => {
    setSending(true)
    try {
      await requestPasswordReset(account.email)
      toast({ title: 'Password link sent', text: `A link to set a new password went to ${account.email}.` })
    } catch (error) {
      toast({ tone: 'err', title: 'The link was not sent', text: ended(error) })
    } finally {
      setSending(false)
    }
  }

  const everywhere = () =>
    ask({
      intent: 'loss',
      title: 'Sign out everywhere?',
      body: 'Every session ends, this one included, and other browsers are forgotten so they must verify again. Use this if you think someone else has your password.',
      confirm: 'Sign out everywhere',
      cancel: 'Cancel',
      onConfirm: () =>
        signOutEverywhere()
          .then(() => signOut())
          .then(() => navigate({ to: '/signin', replace: true }))
          .catch((error: unknown) => {
            throw new Refusal(ended(error))
          }),
    })

  return (
    <>
      <PageHead
        title="Security"
        sub={`Where ${account.name} is signed in, and every sign-in for the last 90 days. Only you see this page.`}
        actions={
          <>
            <Btn variant="outline" busy={sending} onClick={() => void reset()}>
              Change password
            </Btn>
            <Btn variant="destructive" onClick={everywhere}>
              Sign out everywhere
            </Btn>
          </>
        }
      />
      {company ? (
        <Banner
          tone="info"
          title="Looking for the whole company?"
          action={
            <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/settings/$section', params: { section: 'security' } })}>
              Open it
            </Btn>
          }
        >
          The company log, privacy and support access are in Settings › Security and company log.
        </Banner>
      ) : null}
      <section aria-label="Two-step sign-in">
        <TwoStepSection />
      </section>
      <section aria-labelledby="sec-devices">
        <SectionHead id="sec-devices">My devices</SectionHead>
        <Devices />
      </section>
      <section aria-labelledby="sec-history">
        <SectionHead id="sec-history">My sign-in history</SectionHead>
        <History />
      </section>
    </>
  )
}
