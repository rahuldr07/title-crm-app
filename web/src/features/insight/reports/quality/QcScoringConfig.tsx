import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Field } from '@/shared/ui/Form'
import { Checkbox } from '@/shared/ui/Controls'
import type { QcRule } from '@/domain/quality/quality'
import { Note } from '@/shared/ui/Layout'
import { SettingsSection } from '@/shared/ui/SettingsLayout'

export function QcScoringConfig({ rules, on, onRule }: { rules: QcRule[]; on: Record<string, boolean>; onRule: (key: string, on: boolean) => void }) {
  const off = rules.filter((r) => !on[r.k])

  return (
    <>
      <SettingsSection title="What is rated" sub="Each checked stage gets one score from 1 to 5.">
        <Card padded>
          <Note margin={0}>What was wrong goes in the rater's own words, which is what the reasons on the scores page are built from.</Note>
        </Card>
      </SettingsSection>

      <SettingsSection title="Rules" sub="What a rating is required for, and who may see it.">
        <div className="grid gap-2">
          {rules.map((r) => (
            <Field
              key={r.k}
              layout="wrap"
              className={`flex items-start gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm ${on[r.k] ? 'bg-surface2' : 'bg-card'}`}
              label={
                <span>
                  <b>{r.n}</b>
                  <div className="text-13">{r.d}</div>
                </span>
              }
            >
              <Checkbox field checked={on[r.k] ?? false} className="-mt-0.5" onChange={(e) => onRule(r.k, e.target.checked)} />
            </Field>
          ))}
        </div>
        {off.length ? (
          <Banner tone="warning" title={`${off.length} rule${off.length === 1 ? ' is' : 's are'} off, and each has a cost`} margin={0}>
            {off.map((r) => r.cost).join(' ')}
          </Banner>
        ) : null}
      </SettingsSection>

      <SettingsSection title="Reading the scores">
        <Card padded>
          <Note margin={0}>
            Neither quality nor on-budget ranks people on its own. Quality scores sit close together, so a small gap is noise. On-budget is read against peers doing the same stages, because a
            department that misses its budget most of the time would make everyone in it look slow: when a whole department misses, the fix is its budget or its staffing, not the people in it.
            Somebody who has left still appears against the work they did, since the name is kept on the rating.
          </Note>
        </Card>
        <Banner tone="warning" title="Worth deciding what a rating is for" margin={0}>
          Coaching, pay, or a filing requirement — the answer changes whether the person rated should see it, and whether raters will ever give a 3.
        </Banner>
      </SettingsSection>
    </>
  )
}
