import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Card, CardHead } from '@/shared/ui/Card'
import { Btn } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { Field, Fields } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { Anchor } from '@/shared/ui/Anchor'
import { PageHead } from '@/shared/ui/PageHead'
import { AppError } from '@/shared/lib/errors'
import { fetchPlatformMe, fetchTenants, passkeyUnavailable, platformSignOut, provisionTenant, signInWithPasskey } from '@/domain/platform/platform.api'
import { istInstant } from '@/domain/auth/security'
import { provisionProblem } from '@/domain/platform/provision'

const sentence = (e: unknown, fallback: string) => (e instanceof AppError ? e.message : fallback)

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!email.trim()) return setFault('Enter your platform email.')
    setBusy(true)
    setFault(null)
    try {
      await signInWithPasskey(email.trim())
      onDone()
    } catch (e) {
      setFault(sentence(e, 'The passkey was not accepted. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="si">
      <section className="si-side">
        <div className="si-card">
          <h1 className="si-welcome">Platform console</h1>
          <p className="si-sub">
            For Title CRM operators only. Workspace users{' '}
            <Anchor className="font-semibold text-primary underline" href="/signin">
              sign in here
            </Anchor>
            .
          </p>
          <Fault text={fault} />
          {passkeyUnavailable() ? <Note>This browser cannot use passkeys, so it cannot sign in here.</Note> : null}
          <form
            noValidate
            className="si-form"
            onSubmit={(e) => {
              e.preventDefault()
              void go()
            }}
          >
            <Field label="Platform email">
              <Input field type="email" autoComplete="username webauthn" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Btn submit size="lg" className="w-full" busy={busy} disabled={passkeyUnavailable()} why="This browser cannot use passkeys.">
              {busy ? 'Waiting for your passkey…' : 'Sign in with a passkey'}
            </Btn>
          </form>
        </div>
      </section>
    </div>
  )
}

const BLANK = { slug: '', name: '', admin_email: '', admin_name: '' }

function Provision({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState(BLANK)
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const submit = async () => {
    const problem = provisionProblem(form)
    if (problem) return setFault(problem)
    setBusy(true)
    setFault(null)
    try {
      await provisionTenant({ slug: form.slug.trim(), name: form.name.trim(), admin_email: form.admin_email.trim(), admin_name: form.admin_name.trim() })
      setForm(BLANK)
      onDone()
    } catch (e) {
      setFault(sentence(e, 'The company could not be provisioned.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card top={16} padded>
      <CardHead title="Provision a company" />
      <Fault text={fault} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <Fields>
          <Field label="Company name">
            <Input field value={form.name} onChange={set('name')} />
          </Field>
          <Field label="Company address name (slug)">
            <Input field mono value={form.slug} onChange={set('slug')} />
          </Field>
          <Field label="First admin's name">
            <Input field value={form.admin_name} onChange={set('admin_name')} />
          </Field>
          <Field label="First admin's email">
            <Input field type="email" value={form.admin_email} onChange={set('admin_email')} />
          </Field>
        </Fields>
        <div className="pt-3">
          <Btn submit busy={busy}>
            {busy ? 'Provisioning…' : 'Provision company'}
          </Btn>
        </div>
      </form>
    </Card>
  )
}

function Console({ onOut }: { onOut: () => void }) {
  const queryClient = useQueryClient()
  const me = useQuery({ queryKey: ['platform', 'me'], queryFn: fetchPlatformMe, retry: false })
  const tenants = useQuery({ queryKey: ['platform', 'tenants'], queryFn: fetchTenants, retry: false })
  const rows: DataRow[] = (tenants.data ?? []).map((t) => ({
    id: t.id,
    c: [
      { v: t.name, s: t.slug },
      { v: t.status === 'active' ? 'Active' : 'Suspended', tone: t.status === 'active' ? 'ok' : 'warn' },
      { v: t.plan },
      { v: `${t.seats_used} / ${t.seats}`, mono: true },
      { v: t.last_activity_at ? istInstant(t.last_activity_at) : 'Never', sort: t.last_activity_at ?? '' },
    ],
  }))
  return (
    <div className="tf-content">
      <PageHead
        title="Platform console"
        sub={me.data ? `${me.data.name} · ${me.data.email}` : ''}
        actions={
          <Btn
            variant="outline"
            onClick={() =>
              void platformSignOut().finally(() => {
                queryClient.removeQueries({ queryKey: ['platform'] })
                onOut()
              })
            }
          >
            Sign out
          </Btn>
        }
      />
      <Card top={16}>
        <CardHead title={`Companies${tenants.data ? ` · ${tenants.data.length}` : ''}`} />
        <DataTable
          frame={false}
          loading={tenants.isPending}
          cols={[{ l: 'Company', f: 2 }, { l: 'State' }, { l: 'Plan' }, { l: 'Seats' }, { l: 'Last active (IST)' }]}
          rows={rows}
          emptyText={tenants.isError ? sentence(tenants.error, 'Companies could not be read.') : 'No companies yet.'}
        />
      </Card>
      <Provision onDone={() => void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] })} />
    </div>
  )
}

export default function PlatformPage() {
  const queryClient = useQueryClient()
  const me = useQuery({ queryKey: ['platform', 'me'], queryFn: fetchPlatformMe, retry: false })
  if (me.isPending)
    return (
      <div className="tf-content">
        <Note>Opening the platform area…</Note>
      </div>
    )
  if (me.isError) return <SignIn onDone={() => void queryClient.invalidateQueries({ queryKey: ['platform'] })} />
  return <Console onOut={() => void queryClient.resetQueries({ queryKey: ['platform'] })} />
}
