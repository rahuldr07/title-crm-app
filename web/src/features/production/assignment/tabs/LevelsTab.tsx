import { useStageName } from '@/domain/company/naming'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { useLevels } from '@/domain/assignment/levels'
import { useUi } from '@/shared/ui/UiProvider'
import { levelMoves } from '@/domain/assignment/qualification'
import { COVSTAGES, PRIOR_COVERAGE } from '@/data/org'
import { PRODUCTS } from '@/data/catalog'
import { openExceptions } from '@/domain/orders/orders'
import { useStaff } from '@/domain/people/roster'
import { LevelCoverage } from '@/features/production/assignment/LevelCoverage'
import { LevelPeople } from '@/features/production/assignment/LevelPeople'
import { gapWhere, gapsSentence, levelsNoticeTitle } from '@/features/production/assignment/levelsText'
import { useSession } from '@/domain/auth/SessionProvider'
import { Note } from '@/shared/ui/Layout'
import { FilterBar } from '@/shared/ui/FilterBar'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useDraft } from '@/shared/hooks/useDraft'
import { NewLevelForm } from '@/features/production/assignment/forms/NewLevelForm'

export function LevelsTab() {
  const staff = useStaff()
  const stageName = useStageName()
  const { me } = useSession()
  const lv = useLevels(me)
  const { openModal, closeModal, toast } = useUi()
  const names = useDraft<Record<string, string>>(
    Object.fromEntries(lv.levels.flatMap((l) => [[`n:${l.id}`, l.n], [`note:${l.id}`, l.note ?? '']])),
    (key, value) => (key.startsWith('n:') ? lv.rename(key.slice(2), value) : lv.setNote(key.slice(5), value)),
  )
  const { levels, selected, select, onLevel, coverageGaps, personLevel } = lv

  const level = levels.find((l) => l.id === selected) ?? levels[0]
  const gaps = coverageGaps()
  const eligible = staff.filter((x) => x.dep.some((d) => COVSTAGES.includes(d)) && x.active !== false)
  const ungraded = eligible.filter((x) => !personLevel(x.id))
  const covExc = openExceptions().filter((e) => e.why === 'coverage')

  const moves = levelMoves(
    PRIOR_COVERAGE,
    (id) => levels.find((l) => l.id === personLevel(id)) ?? null,
    eligible,
  )

  const newLevel = () =>
    openModal({
      title: 'New product list',
      body: (
        <NewLevelForm
          onCancel={closeModal}
          onAdd={(name) => {
            const r = lv.addLevel(name)
            if (r.refused) return r.refused
            closeModal()
            toast({ title: 'Level added', rec: name.trim(), text: 'It covers nothing until you say what.' })
            return null
          }}
        />
      ),
    })

  const showMoves = () =>
    openModal({
      title: `Coverage that changed for ${moves.length} ${moves.length === 1 ? 'person' : 'people'}`,
      body: (
        <>
          <List>
            {moves.map((m) => (
              <ListItem
                key={m.id}
                icon={<span className="tf-muted">·</span>}
                title={`${m.n} → ${m.lvl}`}
                detail={`was ${m.before}`}
                right={<span className="tf-muted text-13">{m.after}</span>}
              />
            ))}
          </List>
          <Note top={14}>
            Each person was put on the list nearest what they did before, which is rarely an exact fit.
            Anyone who now covers <b>less</b> than they did may start seeing work hold as an exception;
            anyone who covers <b>more</b> may be given something they have not done before. Both are
            worth a minute.
          </Note>
        </>
      ),
      footer: <Btn onClick={closeModal}>Close</Btn>,
    })

  const showGaps = () =>
    openModal({
      title: `${gaps.length} ${gaps.length === 1 ? 'product' : 'products'} no searcher works`,
      body: (
        <>
          <List>
            {gaps.map((g, i) => (
              <ListItem
                key={i}
                icon={<span className="text-danger-text">⚑</span>}
                title={`${stageName(g.stage)} · ${gapWhere(g)}`}
                detail="nobody in this stage has it on their list"
                right={<Chip kind="d">gap</Chip>}
              />
            ))}
          </List>
          <Note top={14}>
            An order for one of these stays unassigned the moment it arrives. Add the product to a list, or
            move a searcher onto a list that has it.
          </Note>
        </>
      ),
      footer: <Btn onClick={closeModal}>Close</Btn>,
    })

  if (!levels.length || !level)
    return (
      <Card>
        <Empty
          icon="◈"
          action={
            <Btn size="sm" onClick={newLevel}>
              ＋ Create the first list
            </Btn>
          }
        >
          No product lists yet. A list names the products the searchers on it can be given.
        </Empty>
      </Card>
    )

  const prodsOn = level.products === 'all' ? PRODUCTS.length : level.products.length
  const held = onLevel(level.id)

  return (
    <>
      <FilterBar label="Levels" facets={<>
        {levels.map((l) => (
          <Pill key={l.id} on={l.id === level.id} count={onLevel(l.id).length} onClick={() => select(l.id)}>
            {l.n}
          </Pill>
        ))}
        <>
          <Btn size="sm" onClick={newLevel}>
            ＋ New list
          </Btn>
        </>
      </>} />

      {covExc.length || gaps.length || moves.length ? (
        <Banner
          tone={covExc.length || gaps.length ? 'warning' : 'info'}
          title={levelsNoticeTitle(covExc.length, gaps.length, moves.length)}
          action={
            <>
              {gaps.length ? (
                <Btn variant="outline" size="sm" onClick={showGaps}>
                  The gaps
                </Btn>
              ) : null}
              {moves.length ? (
                <Btn variant="outline" size="sm" onClick={showMoves}>
                  What moved
                </Btn>
              ) : null}
            </>
          }
        >
          {gapsSentence(gaps)}
          {covExc.length ? ' The orders waiting are on the Unassigned tab.' : ''}
        </Banner>
      ) : null}

      <LevelCoverage
        lv={lv}
        level={level}
        prodsOn={prodsOn}
        held={held}
        names={names}
      />

      <LevelPeople lv={lv} level={level} held={held} eligible={eligible} ungraded={ungraded} />
      <DraftBar drafts={[names]} onSaved={() => toast({ title: 'Product lists saved' })} />
    </>
  )
}
