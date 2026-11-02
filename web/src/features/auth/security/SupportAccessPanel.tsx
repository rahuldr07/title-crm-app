import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Btn } from '@/shared/ui/Button'
import { Input, Select } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useStepUp } from '@/shared/editors/StepUp'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchSupportAccess, grantSupportAccess, revokeSupportAccess } from '@/domain/auth/auth.api'
import { istInstant } from '@/domain/auth/security'
import { AppError } from '@/shared/lib/errors'
import { wallNow } from '@/shared/lib/clock'

const HOURS = ['1', '4', '24', '72'] as const
type Hours = (typeof HOURS)[number]

const live = (expires: string, revoked: string | null) => revoked === null && new Date(expires).getTime() > wallNow().getTime()

export function SupportAccessPanel() {
  const { account } = useSession()
  const queryClient = useQueryClient()
  const { toast } = useUi()
  const stepUp = useStepUp()
  const [hours, setHours] = useState<Hours>('4')
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const grants = useQuery({
    queryKey: ['auth', 'support-access', account?.account_id],
    queryFn: fetchSupportAccess,
    enabled: account !== null,
    retry: false,
  })
  const open = (grants.data ?? []).filter((g) => live(g.expires_at, g.revoked_at))

  const run = async (work: () => Promise<unknown>, done: string, why: string, action: string) => {
    setBusy(true)
    setFault(null)
    try {
      await stepUp.guard(why, work, action)
      toast(done)
      await queryClient.invalidateQueries({ queryKey: ['auth', 'support-access'] })
    } catch (e) {
      setFault(e instanceof AppError ? e.message : 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const rows: DataRow[] = (grants.data ?? []).map((g) => ({
    id: g.id,
    c: [
      { v: istInstant(g.created_at), sort: g.created_at },
      { v: istInstant(g.expires_at), sort: g.expires_at },
      { v: g.revoked_at ? 'Revoked' : live(g.expires_at, g.revoked_at) ? 'Open' : 'Expired', tone: g.revoked_at ? 'gr' : live(g.expires_at, g.revoked_at) ? 'warn' : 'gr' },
      { v: g.note ?? '', small: true },
    ],
  }))

  return (
    <Card top={16}>
      <CardHead
        title="Support access"
        actions={
          <Btn
            size="sm"
            variant="destructive"
            busy={busy} disabled={open.length === 0} why="No support access is open to withdraw."
            onClick={() => void run(revokeSupportAccess, 'Support access withdrawn', 'Withdrawing support access.', 'Withdraw access')}
          >
            Withdraw access
          </Btn>
        }
      />
      <CardBody>
        {fault ? (
          <div role="alert">
            <Banner tone="danger" margin="0 0 12px">
              {fault}
            </Banner>
          </div>
        ) : null}
        <Note plain size="body">
          {open.length
            ? `Platform support can sign in as a member of your company until ${istInstant(open[0]?.expires_at ?? '')}. Every action they take is logged and a banner shows on screen.`
            : 'Platform support cannot sign in to your company. Allow it only when you want them to look into a problem with you.'}
        </Note>
        <div className="flex gap-3 flex-wrap items-end pt-3">
          <Select<Hours>
            label="How long"
            value={hours}
            onChange={setHours}
            options={HOURS.map((h) => [h, `${h} hour${h === '1' ? '' : 's'}`] as const)}
          />
          <Input label="What they are helping with" value={note} onChange={(e) => setNote(e.target.value)} />
          <Btn
            busy={busy}
            onClick={() =>
              void run(
                () => grantSupportAccess({ hours: Number(hours), ...(note.trim() ? { note: note.trim() } : {}) }),
                'Support access allowed',
                'Allowing platform support into your company.',
                'Allow support access',
              )
            }
          >
            Allow support access
          </Btn>
        </div>
      </CardBody>
      <DataTable
        frame={false}
        loading={grants.isPending}
        cols={[{ l: 'Allowed (IST)' }, { l: 'Until (IST)' }, { l: 'State' }, { l: 'Note', f: 2 }]}
        rows={rows}
        emptyText={grants.isError ? 'Grants could not be read.' : 'Support has never been allowed in.'}
      />
    </Card>
  )
}
