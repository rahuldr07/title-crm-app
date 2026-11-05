import { Glyph } from '@/shared/ui/IntentIcon'
import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select } from '@/shared/ui/Controls'
import { Inline, Note } from '@/shared/ui/Layout'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import type { useLevels } from '@/domain/assignment/levels'
import { EVERYSTATE, stateName } from '@/domain/assignment/qualification'
import { PRODUCTS } from '@/data/catalog'
import type { Level, Person } from '@/data/types'
import { AddCountyForm } from '@/features/production/assignment/forms/AddCountyForm'
import { countiesShown, onLevelSentence } from './levelsText'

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
    <div className="mt-5">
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
  chosenStates,
  rest,
  shownStates,
  held,
}: {
  lv: ReturnType<typeof useLevels>
  level: Level
  prodsOn: number
  chosenStates: string[]
  rest: string[]
  shownStates: string[]
  held: Person[]
}) {
  const { openModal, closeModal, toast } = useUi()
  const stageName = useStageName()
  const { setCov, setCounty, countiesIn, levelSentence } = lv

  return (
    <Card padded>
      <Fields>
        <Field label="Level name">
          <Input
            field
            id="lv-n"
            defaultValue={level.n}
            key={`n-${level.id}`}
            onBlur={(e) => lv.rename(level.id, e.target.value)}
          />
        </Field>
        <Field label="What it means">
          <Input
            field
            id="lv-note"
            defaultValue={level.note ?? ''}
            key={`note-${level.id}`}
            placeholder="Learning — the counties they have been shown"
            onBlur={(e) => lv.setNote(level.id, e.target.value)}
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

      <div className="mt-5">
        <Inline align="baseline" gap={10} wrap className="mb-2">
          <div className="tf-heading">States</div>
          <span className="tf-muted text-13">
            {level.states === 'all' ? 'every state' : `${chosenStates.length} of ${EVERYSTATE().length}`}
          </span>
          <span className="ml-auto flex flex-wrap gap-1.5 items-center">
            <Select<string>
              label={`Add a state to ${level.n}`}
              style={{ minWidth: 170, fontSize: 'var(--text-13)' }}
              value=""
              disabled={!rest.length}
              onChange={(v) => v && setCov(level.id, 'addstate', v)}
              options={[
                ['', rest.length ? '＋ Add a state…' : 'every state already'],
                ...rest.map(
                  (st) =>
                    [
                      st,
                      `${st} — ${stateName(st)}${countiesIn(st).length ? ` (${countiesIn(st).length} counties on file)` : ''}`,
                    ] as const,
                ),
              ]}
            />
            <Btn
              variant="outline"
              size="sm"
              disabled={level.states === 'all'}
              why="Already every state."
              onClick={() => setCov(level.id, 'allstates')}
            >
              All
            </Btn>
            <Btn
              variant="outline"
              size="sm"
              disabled={!chosenStates.length}
              why="Already none."
              onClick={() => setCov(level.id, 'nostates')}
            >
              None
            </Btn>
          </span>
        </Inline>
        <Inline wrap gap={6} align={false}>
          {level.states === 'all' ? (
            <span className="tf-muted text-sm">Every state in the country — including any you have not taken work in yet.</span>
          ) : chosenStates.length ? (
            chosenStates.map((st) => (
              <Pill key={st} on title={`Remove ${stateName(st)}`} onClick={() => setCov(level.id, 'state', st)}>
                {st} ×
              </Pill>
            ))
          ) : (
            <span className="tf-muted text-sm">No states yet — add one above.</span>
          )}
        </Inline>
      </div>

      {shownStates.length ? (
        <div className="mt-5">
          <Inline align="baseline" gap={10} className="mb-1">
            <div className="tf-heading">Counties</div>
            <span className="tf-muted text-13">a state with none unticked means the whole state</span>
          </Inline>
          {shownStates.map((st) => {
            const named = level.counties?.[st] ?? []
            const have = countiesIn(st)
            return (
              <div key={st} className="flex items-start gap-2.5 border-b border-border py-2.5 max-[560px]:flex-wrap">
                <span className="w-31.5 flex-none pt-1 max-[560px]:w-auto max-[560px]:flex-auto">
                  <b className="font-mono tabular-nums text-13">{st}</b>
                  <span className="tf-muted text-13"> {stateName(st)}</span>
                </span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 max-[560px]:order-3 max-[560px]:basis-full">
                  {have.map((co) => {
                    const on = !named.length || named.includes(co)
                    return (
                      <Pill key={co} on={on} onClick={() => setCounty(level.id, st, co)}>
                        {on ? <Glyph><path d="m3.5 8.5 3 3 6-7" /></Glyph> : null}
                        {co}
                      </Pill>
                    )
                  })}
                  {have.length ? null : (
                    <span className="tf-muted text-13">No counties on file — this level covers the whole state.</span>
                  )}
                  <Btn
                    variant="outline"
                    size="sm"
                    title={`Add a county in ${stateName(st)}`}
                    onClick={() =>
                      openModal({
                        title: `Add a county in ${stateName(st)}`,
                        body: (
                          <AddCountyForm
                            st={st}
                            onDone={(msg) => {
                              closeModal()
                              toast({ title: msg })
                            }}
                          />
                        ),
                      })
                    }
                  >
                    ＋ County
                  </Btn>
                </div>
                <span className="tf-muted w-19 flex-none pt-1 text-right text-13">{countiesShown(have.length, named.length)}</span>
              </div>
            )
          })}
        </div>
      ) : (
        <Note top={16}>
          Add a state above to choose counties within it.
        </Note>
      )}

      <Banner
        tone={prodsOn && shownStates.length ? 'info' : 'danger'}
       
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
                          right={<span className="tf-muted text-13">on this level</span>}
                        />
                      ))}
                    </List>
                    <Note top={14}>
                      Move these people to another level first. Removing a level out from under somebody would
                      silently widen what they can be given, which is the one change nobody would notice.
                    </Note>
                  </>
                ),
              })
            }}
          >
            Delete level
          </Btn>
        }
      >
        <b>{levelSentence(level)}</b>
        <div className="mt-1 text-13">
          {onLevelSentence(held.length)}
        </div>
      </Banner>
    </Card>
  )
}
