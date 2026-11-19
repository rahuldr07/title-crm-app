import { Meter } from '@/shared/ui/Bar'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import type { StageWork } from '@/domain/quality/quality'
import { Inline, Note } from '@/shared/ui/Layout'
import { ratioText } from '@/shared/lib/format'

export function TimingCard({ t }: { t: StageWork | null }) {
  return (
    <Card>
      <CardHead title="How long your work takes" />
      <CardBody>
        {t ? (
          <>
            <Inline gap={9} align="baseline" className="mb-2.5">
              <b className="font-mono tabular-nums text-title">
                {ratioText(t.ratio)}
              </b>
              <span className="text-foreground">of the time allowed for your stage, typically</span>
            </Inline>
            <div className="relative">
              <Meter value={Math.round(t.ratio * 70)} max={100} tone={t.ratio > 1 ? 'warn' : 'ok'} />
              <span
                aria-hidden="true"
                className="absolute left-[70%] -top-1 h-4.5 w-0.5 rounded-full bg-foreground"
              />
            </div>
            <Note size="label" margin="6px 0 0">The mark is the time allowed.</Note>
            <Note top={12}>
              {t.erratic
                ? `Your typical order is comfortably inside budget. What costs you is the spread — ${t.over} of ${t.c} ran long. Those are worth a look: if the long ones have something in common, that is the thing to raise, not your pace.`
                : t.vsPeers >= 5
                  ? `You come in ahead of others doing the same stages by ${t.vsPeers} points. Keep an eye on the defect count — time saved by skipping a check is not time saved.`
                  : t.vsPeers <= -10
                    ? `Others on the same stages land inside budget ${t.expected}% of the time against your ${t.onBudget}%. That is a real gap, and it is worth asking whether the budget matches the work you are given before treating it as pace.`
                    : 'You track the budget about as closely as everyone else on the same stages.'}
            </Note>
          </>
        ) : (
          <Note margin={0}>
            No timed work in this range.
          </Note>
        )}
      </CardBody>
    </Card>
  )
}
