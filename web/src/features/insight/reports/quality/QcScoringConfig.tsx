import { Banner } from '@/shared/ui/Banner'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field } from '@/shared/ui/Form'
import { Checkbox } from '@/shared/ui/Controls'
import { QC_CRITERIA, QC_SCALE } from '@/domain/quality/quality'
import { setQcRule, useQcRules } from '@/domain/quality/qcRules'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { Inline, Note } from '@/shared/ui/Layout'

export function QcScoringConfig({ coverage }: { coverage?: { cover: number; even: boolean; label: string } | undefined }) {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const rules = useQcRules()
  const off = rules.filter((r) => !r.on)

  return (
    <>
      <Fault text={fault} />
      <Note margin="0 0 16px">
        How work is checked, and what a score is allowed to mean.
      </Note>

      <Card padded>
        <Label>Rating scale</Label>
        <Note bottom={13}>
          Note the direction: <b>1 is the worst outcome and 5 the best</b> — the opposite of what most people
          assume, so the word is shown next to the number everywhere it appears.
        </Note>
        <div className="grid gap-2">
          {QC_SCALE.map(([score, label, kind]) => (
            <Inline key={score} gap={12} className="py-2.5 px-3 border border-border rounded-md bg-muted">
              <Chip kind={kind}>
                {score} · {label}
              </Chip>
              <span className="text-muted-foreground text-13 ml-auto">
                {score === 1 ? 'blocks delivery until resolved' : score <= 3 ? 'logged as a defect' : 'passes'}
              </span>
            </Inline>
          ))}
        </div>
      </Card>

      <Card padded top={18}>
        <Label>What gets scored</Label>
        <Note bottom={13}>
          One number couldn't say <i>what</i> was wrong. Three can.
        </Note>
        <div className="grid gap-2">
          {QC_CRITERIA.map(([name, , question]) => (
            <Inline key={name} align="flex-start" gap={12} className="py-3 px-3.5 border border-border rounded-md">
              <span className="text-success-strong">✓</span>
              <span>
                <b>{name}</b>
                <div className="text-13">
                  {question}
                </div>
              </span>
            </Inline>
          ))}
        </div>
      </Card>

      <Card padded top={18}>
        <Label>Rules</Label>
        <div className="grid gap-2">
          {rules.map((r) => (
            <Field
              key={r.k}
              layout="wrap"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 11,
                fontSize: 'var(--text-sm)',
                padding: '12px 14px',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                background: r.on ? 'var(--muted)' : 'var(--card)',
              }}
              label={
                <span>
                  <b>{r.n}</b>
                  <div className="text-13">
                    {r.d}
                  </div>
                </span>
              }
            >
              <Checkbox
                field
                checked={r.on}
                className="-mt-0.5"
                onChange={(e) => refuse(setQcRule(me, r.k, e.target.checked))}
              />
            </Field>
          ))}
        </div>
        {off.length ? (
          <Banner
            tone="warning"
            title={`${off.length} rule${off.length === 1 ? ' is' : 's are'} off, and each has a cost`}
            top={14}
          >
            {off.map((r) => r.cost).join(' ')}
          </Banner>
        ) : null}
      </Card>

      <Card padded top={18}>
        <Label>Reading the scores</Label>
        <Note>
          Neither quality nor on-budget ranks people on its own. Quality scores sit close together, so a small gap is
          noise. On-budget is read against peers doing the same stages, because a department that misses its budget
          most of the time would make everyone in it look slow: when a whole department misses, the fix is its budget
          or its staffing, not the people in it. Somebody who has left still appears against the work they did, since
          the name is kept on the rating.
        </Note>
      </Card>

      <Banner tone="warning" title="Worth deciding what a rating is for" top={18}>
        {coverage
          ? `${coverage.cover}% of the work in this range (${coverage.label}) was rated${coverage.even ? ', and almost every score is a 5, so the scores are not separating anyone' : ''}. `
          : null}
        Coaching, pay, or a filing requirement — the answer changes whether the person rated should see it,
        and whether raters will ever give a 3.
      </Banner>
    </>
  )
}
