import { useState } from 'react'
import { z } from 'zod/mini'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Banner } from './Banner'
import { Btn } from './Button'
import { Field, Fields, Form, FormActions, FormAlert } from './Form'
import { Input } from './Controls'
import { LSTATE, isBrokenLink, lastCheckAge, nextLinkCheck } from '@/domain/counties/links'
import { daysSince, fmtDT, fmtDate, TZ } from '@/shared/lib/format'
import { checkHref } from '@/domain/counties/linkCheckText'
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
  onDone: (spec: ToastSpec) => void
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
  const [opened, setOpened] = useState(false)
  const href = checkHref(l, server)

  const rec = `${county.n}, ${county.st} · ${type.n}`
  const done = (refused: string | null, title: string) => (refused ? alert.fail(refused) : onDone({ title, rec }))
  const settle = (work: Promise<string | null>, title: string) => void work.then((failed) => done(failed, title))

  return (
    <Form
      form={form}
      onSubmit={({ url }) => {
        const title = url.trim() ? 'Link saved, awaiting a check' : 'Link removed'
        if (server) return settle(writes.saveLink(county, type.k, url), title)
        done(saveLink(me, county.n, county.st, type.k, { url }), title)
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        <Field label="Address" wide name="url">
          <Input field mono id="lk-u" placeholder="no link on file" autoComplete="off" style={{ fontSize: 'var(--text-13)' }} />
        </Field>
      </Fields>

      {l.at ? (
        <Banner tone={failing ? 'danger' : 'success'} style={{ marginTop: 14 }}>
          <span style={{ fontSize: 'var(--text-13)' }}>
            {LSTATE[l.s][0]}, checked {fmtDT(l.at)} {TZ}
            {l.ms !== undefined ? ` in ${l.ms} ms` : ''}
            {l.err ? `. ${l.err}` : ''}
          </span>
        </Banner>
      ) : null}

      {failing ? (
        <Banner
          tone="danger"
         
          title={<span style={{ fontSize: 'var(--text-13)' }}>{LSTATE[l.s][0]}{l.err ? ` — ${l.err}` : ''}</span>}
          style={{ marginTop: 14 }}
        >
          <span style={{ fontSize: 'var(--text-13)' }}>
            First seen {l.since ? daysSince(l.since) : '—'} days ago. Searchers working {county.n} have
            been without it since.
          </span>
        </Banner>
      ) : null}

      <Banner tone="info" style={{ marginTop: 14 }}>
        <span style={{ fontSize: 'var(--text-13)' }}>
          Checked every {check.every} {check.every === 1 ? 'day' : 'days'}. Last run {last ?? 'never'},
          next {fmtDate(nextLinkCheck())}.
          {href ? (
            <span className="mt-1 block">
              This demo cannot test the address itself.{' '}
              <a className="font-semibold underline" href={href} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>
                Open it<span aria-hidden="true"> ↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>{' '}
              to check it{opened ? ', and mark it working only if the page loaded.' : '. Once you have, you can mark it working here.'}
            </span>
          ) : null}
        </span>
      </Banner>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {href && opened ? (
          <Btn
            variant="outline"
            onClick={() => done(saveLink(me, county.n, county.st, type.k, { markOk: true }), 'Link marked working')}
          >
            It loaded: mark working
          </Btn>
        ) : null}
        <Btn submit>Save link</Btn>
      </FormActions>
    </Form>
  )
}
