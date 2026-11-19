import { Glyph } from '@/shared/ui/IntentIcon'
import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Field, Fields } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { Inline, Note } from '@/shared/ui/Layout'
import { Card } from '@/shared/ui/Card'
import type { DraftState } from '@/shared/hooks/useDraft'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import type { useLevels } from '@/domain/assignment/levels'
import { PRODUCTS } from '@/data/catalog'
import type { Level, Person } from '@/data/types'
import { onLevelSentence } from './levelsText'

function PillRow({
  label,
  count,
  total,
  onAll,
  onNone,
  children,
}: {
  label: string
  count: number
  total: number
  onAll: () => void
  onNone: () => void
  children: React.ReactNode
}) {
  return (
    <div className="mt-(--stack)">
      <Inline align="baseline" gap={10} className="mb-2">
        <div className="tf-heading">{label}</div>
        <span className="tf-muted text-13">
          {count} of {total}
        </span>
        <span className="ml-auto flex gap-1.5">
          <Btn variant="outline" size="sm" disabled={count === total} why="Already all of them." onClick={onAll}>
            All
          </Btn>
          <Btn variant="outline" size="sm" disabled={count === 0} why="Already none." onClick={onNone}>
            None
          </Btn>
        </span>
      </Inline>
      <Inline wrap gap={6} align={false}>
        {children}
      </Inline>
    </div>
  )
}

export function LevelCoverage({
  lv,
  level,
  prodsOn,
  held,
  names,
}: {
  lv: ReturnType<typeof useLevels>
  level: Level
  prodsOn: number
  held: Person[]
  names: DraftState<Record<string, string>>
}) {
  const { openModal, toast } = useUi()
  const stageName = useStageName()
  const { setCov, levelSentence } = lv

  return (
    <SettingsSection title="What this list covers" sub="What the searchers on this list can be given.">
      <Card padded>
        <Fields>
          <Field label="List name">
            <Input
              field
              id="lv-n"
              value={names.value[`n:${level.id}`] ?? ''}
              onChange={(e) => names.set(`n:${level.id}`, e.target.value)}
            />
          </Field>
          <Field label="What it means">
            <Input
              field
              id="lv-note"
              value={names.value[`note:${level.id}`] ?? ''}
              placeholder="Learning: current owner searches only"
              onChange={(e) => names.set(`note:${level.id}`, e.target.value)}
            />
          </Field>
        </Fields>

        <PillRow
          label="Products"
          count={prodsOn}
          total={PRODUCTS.length}
          onAll={() => setCov(level.id, 'allproducts')}
          onNone={() => setCov(level.id, 'noproducts')}
        >
          {PRODUCTS.map((pr) => {
            const on = level.products === 'all' || level.products.includes(pr.id)
            return (
              <Pill key={pr.id} on={on} title={pr.n} onClick={() => setCov(level.id, 'product', pr.id)}>
                {on ? <Glyph><path d="m3.5 8.5 3 3 6-7" /></Glyph> : null}
                {pr.id}
              </Pill>
            )
          })}
        </PillRow>

        <Banner
          tone={prodsOn ? 'info' : 'danger'}
       
          top={20}
          action={
            <Btn
              variant="outline"
              size="sm"
              onClick={() => {
                const r = lv.remove(level.id)
                if (r.ok) return toast({ title: `${level.n} removed` })
                openModal({
                  title: `${level.n} is in use`,
                  body: (
                    <>
                      <List>
                        {r.held.map((p) => (
                          <ListItem
                            key={p.id}
                            icon={<Avatar name={p.n} />}
                            title={p.n}
                            detail={p.dep.map(stageName).join(', ')}
                            right={<span className="tf-muted text-13">on this list</span>}
                          />
                        ))}
                      </List>
                      <Note top={14}>
                        Move these people to another list first. Removing a list from under somebody would
                        silently widen what they can be given.
                      </Note>
                    </>
                  ),
                })
              }}
            >
              Delete list
            </Btn>
          }
        >
          <b>{levelSentence(level)}</b>
          <div className="mt-1 text-13">
            {onLevelSentence(held.length)}
          </div>
        </Banner>
      </Card>
    </SettingsSection>
  )
}
