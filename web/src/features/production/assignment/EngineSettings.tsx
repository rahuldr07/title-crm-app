import { Card, Label } from '@/shared/ui/Card'
import { Field, ReadOnly } from '@/shared/ui/Form'
import { Seg } from '@/shared/ui/Tabs'
import { ENGINEOPTS } from '@/data/org'
import type { EngineConfig } from '@/data/types'
import { Banner } from '@/shared/ui/Banner'

export function EngineSettings({
  engine,
  onPick,
}: {
  engine: EngineConfig
  onPick: <K extends keyof EngineConfig>(k: K, v: EngineConfig[K]) => void
}) {
  return (
    <Card padded>
      <Label>When the engine runs</Label>
      <div className="grid gap-3.5">
        {(
          [
            ['trigger', 'Trigger'],
            ['commit', 'Commit'],
            ['onChange', 'If a rule changes'],
          ] as [keyof EngineConfig, string][]
        ).map(([k, label]) => {
          const opts = ENGINEOPTS[k]
          const cur = opts.find((o) => o[0] === engine[k]) ?? opts[0]
          if (k === 'onChange')
            return (
              <Field key={k} as="text" label={label}>
                <ReadOnly>{opts.find((o) => o[0] === 'rerun')?.[1] ?? 'Re-run today’s'}</ReadOnly>
                <div className="tf-help">
                  Fixed on this board: a rule change re-places today’s work. “{opts.find((o) => o[0] === 'new')?.[1]}” becomes a choice once
                  placement runs on the server.
                </div>
              </Field>
            )
          return (
            <Field key={k} as="group" id={`eg-${k}`} label={label}>
              <Seg<string>
                field
                value={engine[k]}
                onChange={(v) => onPick(k, v as EngineConfig[typeof k])}
                options={opts.map((o) => [o[0], o[1]] as const)}
              />
              <div className="tf-help">{cur?.[2]}</div>
            </Field>
          )
        })}
        {engine.trigger !== 'arrival' || engine.commit !== 'auto' ? (
          <Banner tone="warning" className="m-0"><b>The board still shows placement on arrival.</b> The setting is saved; the board
              models placement on arrival only, and drawing the others would be inventing a
              result.</Banner>
        ) : null}
      </div>
    </Card>
  )
}
