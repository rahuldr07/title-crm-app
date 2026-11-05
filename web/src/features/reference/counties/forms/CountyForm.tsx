import { Refusal } from '@/shared/lib/refusal'
import { LinkPill } from '@/shared/ui/LinkPill'
import { everyText, notifyText } from '@/domain/counties/linkCheckText'
import { useCoverageWrites } from '@/domain/counties/useCoverageServer'
import { daysSince } from '@/shared/lib/format'
import { countyName, removeCounty, saveCounty, useCoverage } from '@/domain/counties/counties'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input, Select } from '@/shared/ui/Controls'
import { US_STATES } from '@/data/catalog'
import { Label } from '@/shared/ui/Card'
import { isBrokenLink } from '@/domain/counties/links'
import type { County, CountyLink } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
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
  const ask = useConfirm()
  const { closeAll, toast } = useUi()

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

  const confirmRemove = (county: County) => {
    const held = linkTypes.filter((t) => county.links[t.k]?.u).length
    ask({
      intent: 'loss',
      title: `Remove ${countyName(county.n, county.st)}, ${county.st}?`,
      body: `It comes off the coverage record. ${
        held ? `The ${held} link${held === 1 ? '' : 's'} on file ${held === 1 ? 'goes' : 'go'} with it.` : 'It has no links on file, so nothing else is lost.'
      } Order intake validates against this record, so an order for ${county.n} can no longer be taken.`,
      confirm: `Remove ${county.n}`,
      cancel: 'Keep it',
      onConfirm: async () => {
        if (server) {
          const failed = await writes.removeCounty(county)
          if (failed) throw new Refusal(failed)
          closeAll()
          return toast({ title: 'County removed', rec: `${county.n}, ${county.st}` })
        }
        const refused = removeCounty(me, county.n, county.st)
        if (refused) throw new Refusal(refused)
        closeAll()
        toast({ title: 'County removed', rec: `${county.n}, ${county.st}` })
      },
    })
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
          <Select
            field
            id="cy-s"
            disabled={server && county !== null}
            why="The state of a county on the server cannot be changed."
            options={[
              ...(county ? [] : [['', 'Choose a state'] as const]),
              ...Object.entries(US_STATES).map(([k, v]) => [k, `${k} · ${v}`] as const),
            ]}
          />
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
                  {county ? <span className="ml-2 align-middle"><LinkPill status={l.s} /></span> : null}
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
                  fontSize: 'var(--text-13)',
                  ...(flagged
                    ? { borderColor: 'var(--alert-surface-border)', background: 'var(--alert-surface)' }
                    : {}),
                }}
              />
              {l.err ? (
                <div className="tf-error">
                  {l.err}, first seen {l.since ? daysSince(l.since) : '—'} days ago
                </div>
              ) : null}
            </Field>
          )
        })}
      </div>

      <Banner tone="info" margin="16px 0 0">
        <span className="text-13">
          All {linkTypes.length} are checked automatically every {everyText(check.every)}. Anything
          that stops working is reported to {notifyText(check.notify)}.
        </span>
      </Banner>

      <FormActions>
        {county ? (
          <Btn variant="destructive" className="sm:mr-auto" onClick={() => confirmRemove(county)}>
            Remove
          </Btn>
        ) : null}
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{county ? 'Save county' : 'Add county'}</Btn>
      </FormActions>
    </Form>
  )
}
