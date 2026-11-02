import { whoName } from '@/domain/people/roster'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Field } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Inline, Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import type { useLevels } from '@/domain/assignment/levels'
import { COVSTAGES } from '@/data/org'
import type { Level, Person } from '@/data/types'
import { levelBadge } from './levelsText'

export function LevelPeople({
  lv,
  level,
  held,
  eligible,
  ungraded,
}: {
  lv: ReturnType<typeof useLevels>
  level: Level
  held: Person[]
  eligible: Person[]
  ungraded: Person[]
}) {
  const navigate = useGo()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const place = (id: string, lid: string, done: string) => {
    if (refuse(lv.setPersonLevel(id, lid))) toast({ title: done })
  }
  const stageName = useStageName()
  const { levels, onLevel, levelSentence, personLevel } = lv

  return (
    <>
      <Fault text={fault} />
      <Card padded top={16}>
        <Inline gap={12} wrap>
          <div className="tf-eyebrow">Who is on {level.n}</div>
          <Inline gap={8} className="ml-auto">
            <Field layout="bare" label="Add somebody" className="tf-muted text-label">
              <Select<string>
                field
                id="lv-add"
                style={{ minWidth: 200 }}
                value=""
                onChange={(v) => v && place(v, level.id, `${whoName(v)} → ${level.n}`)}
                options={[
                  ['', '— choose —'],
                  ...eligible
                    .filter((x) => personLevel(x.id) !== level.id)
                    .map((x) => {
                      const cur = personLevel(x.id)
                      return [x.id, `${x.n} — ${cur ? (levels.find((l) => l.id === cur)?.n ?? '') : 'no level'}`] as const
                    }),
                ]}
              />
            </Field>
          </Inline>
        </Inline>
        <Inline wrap gap={8} align={false} className="mt-3">
          {held.length ? (
            held.map((x) => (
              <span
                key={x.id}
                className="inline-flex items-center gap-2 border border-border rounded-full py-1 pl-1 pr-1.5 bg-muted"
              >
                <Avatar
                  small
                  name={x.n}
                  title={`Open ${x.n}`}
                  onClick={() => navigate({ to: '/staff/$personId', params: { personId: x.id } })}
                />
                <b className="text-small">{x.n}</b>
                <Btn
                  variant="outline"
                  size="sm"
                  className="py-0.5 px-2"
                  aria-label={`Take ${x.n} off ${level.n}`}
                  onClick={() => place(x.id, '', `${x.n} has no level — takes anything`)}
                >
                  ×
                </Btn>
              </span>
            ))
          ) : (
            <span className="tf-muted text-body">Nobody yet — add someone above.</span>
          )}
        </Inline>
        {ungraded.length ? (
          <Note top={14}>
            <b>{ungraded.length} not on any level:</b> {ungraded.map((x) => x.n).join(', ')} — they are unrestricted
            until you put them on one.
          </Note>
        ) : null}
      </Card>

      <Card padded top={16}>
        <div className="tf-eyebrow mb-2">The whole ladder</div>
        <List>
          {levels.map((l) => (
            <ListItem
              key={l.id}
              icon={<span className="tf-avatar tf-avatar--brand">{levelBadge(l.n)}</span>}
              title={l.n}
              detail={levelSentence(l)}
              right={<span className="font-mono tabular-nums tf-muted">{onLevel(l.id).length}</span>}
            />
          ))}
        </List>
        <Note top={12}>
          Levels govern <b>{COVSTAGES.map(stageName).join(' and ')}</b> only — the stages where local knowledge is what is being
          bought. Typing and {stageName('RTS')} work from what the searcher found.
        </Note>
      </Card>
    </>
  )
}
