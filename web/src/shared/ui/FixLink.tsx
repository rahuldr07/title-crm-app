import { z } from 'zod/mini'
import { Banner } from './Banner'
import { Btn } from './Button'
import { Field, Fields, Form, FormActions, FormAlert } from './Form'
import { Input } from './Controls'
import { LSTATE, isBrokenLink, lastCheckAge, nextLinkCheck } from '@/domain/counties/links'
import { daysSince, fmtDT, fmtDate, TZ } from '@/shared/lib/format'
import { saveLink, useCoverage } from '@/domain/counties/counties'
import type { County, LinkType } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useCoverageWrites } from '@/domain/counties/useCoverageServer'
import { useZodForm } from '@/shared/hooks/useZodForm'

const schema = z.object({ url: z.string() })

export function FixLink({
  county,
  type,
  onDone,
  onCancel,
}: {
  county: County
  type: LinkType
  onDone: (message: string) => void
  onCancel: () => void
}) {
  const { check, server } = useCoverage()
  const writes = useCoverageWrites()
  const { me } = useSession()
  const l = county.links[type.k] ?? { u: '', s: 'none' as const }
  const form = useZodForm(schema, { url: l.u })
  const alert = useFormAlert()
  const failing = isBrokenLink(l)
  const last = lastCheckAge()

  const done = (refused: string | null, message: string) => (refused ? alert.fail(refused) : onDone(message))
  const settle = (work: Promise<string | null>, message: string) => void work.then((failed) => done(failed, message))

  return (
    <Form
      form={form}
      onSubmit={({ url }) => {
        const message = url.trim()
          ? `${type.n} — ${county.n} saved, awaiting a check`
          : `${type.n} — ${county.n} link removed`
        if (server) return settle(writes.saveLink(county, type.k, url), message)
        done(saveLink(me, county.n, county.st, type.k, { url }), message)
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        <Field label="Address" wide name="url">
          <Input field mono id="lk-u" placeholder="no link on file" autoComplete="off" style={{ fontSize: 'var(--t-small)' }} />
        </Field>
      </Fields>

      {l.at ? (
        <Banner kind={failing ? 'd' : 'v'} icon={failing ? '⚑' : '✓'} style={{ marginTop: 14 }}>
          <span style={{ fontSize: 'var(--t-small)' }}>
            {LSTATE[l.s][0]}, checked {fmtDT(l.at)} {TZ}
            {l.ms !== undefined ? ` in ${l.ms} ms` : ''}
            {l.err ? `. ${l.err}` : ''}
          </span>
        </Banner>
      ) : null}

      {failing ? (
        <Banner
          kind="d"
          icon="⚑"
          title={<span style={{ fontSize: 'var(--t-small)' }}>{LSTATE[l.s][0]}{l.err ? ` — ${l.err}` : ''}</span>}
          style={{ marginTop: 14 }}
        >
          <span style={{ fontSize: 'var(--t-small)' }}>
            First seen {l.since ? daysSince(l.since) : '—'} days ago. Searchers working {county.n} have
            been without it since.
          </span>
        </Banner>
      ) : null}

      <Banner kind="b" icon="◷" style={{ marginTop: 14 }}>
        <span style={{ fontSize: 'var(--t-small)' }}>
          Checked every {check.every} {check.every === 1 ? 'day' : 'days'}. Last run {last ?? 'never'},
          next {fmtDate(nextLinkCheck())}.
        </span>
      </Banner>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {server ? null : (
          <Btn
            variant="outline"
            onClick={() => done(saveLink(me, county.n, county.st, type.k, { markOk: true }), `${type.n} — ${county.n} marked working`)}
          >
            Mark working
          </Btn>
        )}
        <Btn submit>Save link</Btn>
      </FormActions>
    </Form>
  )
}
