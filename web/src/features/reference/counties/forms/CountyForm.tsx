import { useState } from 'react'
import { useCoverageWrites } from '@/domain/counties/useCoverageServer'
import { daysSince } from '@/shared/lib/format'
import { countyName, removeCounty, saveCounty, useCoverage } from '@/domain/counties/counties'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { Label } from '@/shared/ui/Card'
import { LSTATE, isBrokenLink } from '@/domain/counties/links'
import type { County, CountyLink } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { Note } from '@/shared/ui/Layout'
import { countySchema } from './countySchema'

export function CountyForm({
  county,
  onDone,
  onCancel,
}: {
  county: County | null
  onDone: () => void
  onCancel: () => void
}) {
  const { counties, linkTypes, check, server } = useCoverage()
  const writes = useCoverageWrites()
  const form = useZodForm(countySchema(counties, county), {
    n: county?.n ?? '',
    st: county?.st ?? '',
    idx: county?.idx ? String(county.idx) : '',
    urls: linkTypes.map((t) => county?.links[t.k]?.u ?? ''),
  })
  const alert = useFormAlert()
  const { me } = useSession()
  const [confirming, setConfirming] = useState(false)

  const submit = ({ n, st, idx, urls }: { n: string; st: string; idx: string; urls: string[] }) => {
    const links: Record<string, CountyLink> = {}
    for (const [i, t] of linkTypes.entries()) {
      const u = urls[i] ?? ''
      const prev = county?.links[t.k] ?? null
      links[t.k] = !u
        ? { u: '', s: 'none' }
        : prev && prev.u === u
          ? prev
          : { u, s: 'unchecked' }
    }

    const parsed = parseInt(idx, 10)
    if (server) {
      void writes
        .saveCounty(
          {
            n,
            st,
            idx: Number.isFinite(parsed) ? parsed : null,
            urls: Object.fromEntries(linkTypes.map((t, i) => [t.k, urls[i] ?? ''])),
          },
          county,
        )
        .then((failed) => (failed ? alert.fail(failed) : onDone()))
      return
    }
    const refused = saveCounty(
      me,
      { n, st, idx: Number.isFinite(parsed) ? parsed : null, links },
      county ? { n: county.n, st: county.st } : undefined,
    )
    if (refused) return alert.fail(refused)
    onDone()
  }

  if (confirming && county) {
    const held = linkTypes.filter((t) => county.links[t.k]?.u).length
    return (
      <>
        <Note size="body" plain>
          Removing <b>{countyName(county.n, county.st)}, {county.st}</b> takes it off the coverage record.{' '}
          {held
            ? `The ${held} link${held === 1 ? '' : 's'} on file ${held === 1 ? 'goes' : 'go'} with it.`
            : 'It has no links on file, so nothing else is lost.'}
        </Note>
        <Banner kind="d" icon="⚑" top={14}>
          Order intake validates against this record, so an order for {county.n} can no longer be
          taken.
        </Banner>
        <FormActions>
          <Btn variant="outline" onClick={() => setConfirming(false)}>
            Cancel
          </Btn>
          <Btn
            variant="destructive"
            onClick={() => {
              if (server) {
                void writes.removeCounty(county).then((failed) => {
                  if (!failed) return onDone()
                  setConfirming(false)
                  alert.fail(failed)
                })
                return
              }
              const refused = removeCounty(me, county.n, county.st)
              if (refused) {
                setConfirming(false)
                return alert.fail(refused)
              }
              onDone()
            }}
          >
            Remove {county.n}
          </Btn>
        </FormActions>
      </>
    )
  }

  return (
    <Form form={form} onSubmit={submit}>
      <FormAlert alert={alert} bottom={14} />

      <Fields>
        <Field label="County" name="n">
          <Input field id="cy-n" autoComplete="off" />
        </Field>
        <Field
          label="State"
          name="st"
          deps={['n']}
          hint={server && county ? 'The state of a county on the server cannot be changed. Remove it and add it again under the right state.' : undefined}
        >
          <Input field id="cy-s" maxLength={2} placeholder="PA" autoComplete="off" readOnly={server && county !== null} />
        </Field>
        <Field
          label="Recorder index starts"
          wide
          name="idx"
          hint="A search that has to go deeper than this needs a courthouse trip. Quoting uses it."
        >
          <Input field mono id="cy-i" placeholder="leave blank if manual" autoComplete="off" />
        </Field>
      </Fields>

      <div className="mt-4.5">
        <Label>Links</Label>
      </div>
      <div className="grid gap-2">
        {linkTypes.map((t, i) => {
          const l = county?.links[t.k] ?? { u: '', s: 'none' as const }
          const flagged = isBrokenLink(l)
          return (
            <Field
              key={t.k}
              id={`cy-${t.k}`}
              name={`urls.${i}`}
              label={
                <>
                  {t.n}
                  {county ? (
                    <span
                      className={`chip ${LSTATE[l.s][1]} text-mini py-0.5 px-2 ml-1`}
                    >
                      {LSTATE[l.s][0]}
                    </span>
                  ) : null}
                </>
              }
            >
              <Input
                field
                label={t.n}
                mono
                placeholder="no link on file"
                autoComplete="off"
                style={{
                  fontSize: 'var(--t-small)',
                  ...(flagged
                    ? { borderColor: 'var(--flagline)', background: 'var(--flag)' }
                    : {}),
                }}
              />
              {l.err ? (
                <div className="hint bad">
                  {l.err} — first seen {l.since ? daysSince(l.since) : '—'} days ago
                </div>
              ) : null}
            </Field>
          )
        })}
      </div>

      <Banner kind="b" icon="◷" margin="16px 0 0">
        <span className="text-small">
          All {linkTypes.length} are checked automatically every {check.every} days. Anything
          that stops working is reported to{' '}
          {check.notify === 'admins' ? 'company admins' : check.notify}.
        </span>
      </Banner>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {county ? (
          <Btn variant="destructive" onClick={() => setConfirming(true)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit>{county ? 'Save county' : 'Add county'}</Btn>
      </FormActions>
    </Form>
  )
}
