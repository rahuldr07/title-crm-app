import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStatuses } from '@/domain/company/statuses'
import { statusCode } from '@/domain/clients/clients.map'
import { CLIENT_CAPABILITY } from '@/domain/company/clients'
import { remember } from '@/domain/search/recents'
import { totalOf, type SeedScope } from '@/domain/search/search'
import { ordersAddress, readWords } from '@/domain/search/searchWords'
import { useFound, useFoundWithout } from '@/domain/search/useFound'
import { now, wallNow } from '@/shared/lib/clock'
import { personAccess } from '@/features/configure/people/detail/personDetail'
import { useDebounced } from '@/shared/hooks/useDebounced'
import { useGo } from '@/shared/hooks/useGo'
import { Palette } from '@/shared/ui/Palette'
import { useOrderBook } from '@/domain/orders/orderBook'
import { useConfirm } from '@/shared/ui/Confirm'
import { useCopy } from '@/shared/ui/useCopy'
import { PERSISTS } from '@/shared/lib/persisted'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { onApple, searchScope } from '@/app/paletteKey'
import { RESET_DEMO_CONFIRM } from '@/app/resetDemo'
import { actsOf, whoMay, type Act } from './actions'
import { localGroups, rememberedOf, RESET_DEMO, SHORTCUT_HELP, termsOf } from './localSearch'
import { arrange, dropsChips, exactOf, holdsEnter, leftover, noneFound, serverGroups, variants, WAIT_MS } from './merge'
import { Preview } from './Preview'
import { useHome } from './useHome'
import { viewOf } from './view'

export default function SearchBox({ open, onOpenChange, landing, onHelp }: { open: boolean; onOpenChange: (open: boolean) => void; landing: RefObject<HTMLElement | null>; onHelp: () => void }) {
  const { me, account, can } = useSession()
  const { copy } = useCopy()
  useOrderBook()
  const navigate = useGo()
  const confirm = useConfirm()
  const helpNext = useRef(false)
  const resetNext = useRef(false)
  const [search, setText] = useState('')
  const [moved, setMoved] = useState(false)
  const [was, setWas] = useState<string[]>([])
  const waiter = useRef<((key: string | null) => void) | null>(null)
  const setSearch = (next: string) => {
    setMoved(false)
    setText(next)
  }
  const who = {
    server: !!account,
    resettable: PERSISTS,
    switchable: DEMO_IDENTITY,
  }
  const home = useHome(open)
  const statuses = useStatuses()
  const stages = useMemo(() => statuses.map(([key, [name]]) => ({ key, code: statusCode(key), name })), [statuses])
  const today = account ? wallNow() : now()
  const readOf = (t: string) => readWords(t, stages, today)
  const read = readOf(search)
  const settled = useDebounced(search, 150)
  const typed = termsOf(search)
  const asked = readOf(settled)
  const scope: SeedScope = useMemo(
    () => ({
      person: (id) => !!me && personAccess(me.id, id, can).performance,
      clients: can(CLIENT_CAPABILITY),
      prospects: can(CLIENT_CAPABILITY),
      invoices: can('pricing') && can('invoices.view'),
      leaveToday: can('leave.view') || can('leave.approve'),
    }),
    [me, can],
  )
  const lookup = useFound(asked, scope)
  const fresh = settled === search
  const found = lookup.found
  const settledNow = fresh && !lookup.pending
  const local = localGroups(me, search, who)
  const unused = leftover(typed, found)
  const shown = local.length || !unused.length ? local : localGroups(me, unused.join(' '), who)
  const others = shown.length + (found ? totalOf(found) - (found.orders?.total ?? 0) : 0)
  const dropped = settledNow && dropsChips(found, asked.chips.length, others)
  const whole = { ...asked, rest: asked.q, chips: [], filters: {} }
  const again = useFound(whole, scope, dropped)
  const pending = !!account && typed.length > 0 && (!settledNow || again.pending)
  const seen = found && dropped && again.found ? { ...found, orders: again.found.orders, corrected: again.found.corrected } : found
  const relax = useFoundWithout(variants(settled, asked.chips, readOf), scope, settledNow && noneFound(found, shown.length, pending))
  const groups = arrange(shown, seen ? serverGroups(seen, typed, ordersAddress(dropped ? whole : asked, stages, found?.holder?.id)) : [], moved, was)
  const waiting = holdsEnter(read.rest, pending)
  const may = whoMay(account, can)
  const items = [...shown.flatMap((g) => g.items), ...home.groups.flatMap((g) => g.items)]
  const keep = (key: string) => {
    const item = [...groups, ...home.groups].flatMap((g) => g.items).find((i) => i.key === key)
    const kept = item && rememberedOf(item)
    if (me && kept) remember(me.id, kept)
  }
  const run = (a: Act) => ('copy' in a ? copy(a.copy, a.what) : navigate(a.go))

  useEffect(() => {
    if (pending || !waiter.current) return
    waiter.current(exactOf(found))
    waiter.current = null
  }, [pending, found])

  const hold = () =>
    new Promise<string | null>((resolve) => {
      waiter.current = resolve
      window.setTimeout(() => {
        if (waiter.current !== resolve) return
        waiter.current = null
        resolve(null)
      }, WAIT_MS)
    })

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}, or pick an action`}
      search={search}
      onSearch={setSearch}
      onMove={() => {
        setMoved(true)
        setWas(groups.map((g) => g.heading))
      }}
      onHold={hold}
      view={viewOf({
        home: home.groups,
        lead: home.lead,
        groups,
        terms: typed,
        search,
        read,
        dropped,
        pending,
        offline: lookup.offline,
        corrected: seen?.corrected ?? [],
        relax,
        waiting,
        onSearch: setSearch,
      })}
      second={onApple(navigator.platform) ? '⌘' : 'Ctrl'}
      preview={(key, act) => (
        <Preview
          itemKey={key}
          found={seen}
          local={items}
          acts={key ? actsOf(key, seen, items, may) : []}
          onAct={(a) =>
            act(() => {
              if (key && !('copy' in a)) keep(key)
              run(a)
            }, !('copy' in a))
          }
        />
      )}
      onPick={(key, second) => {
        keep(key)
        if (key === SHORTCUT_HELP) helpNext.current = true
        else if (key === RESET_DEMO) resetNext.current = true
        else {
          const acts = actsOf(key, seen, items, may)
          const act = acts[second ? 1 : 0] ?? acts[0]
          if (act) run(act)
        }
      }}
      onClosed={() => {
        setSearch('')
        if (resetNext.current) {
          resetNext.current = false
          confirm(RESET_DEMO_CONFIRM)
        }
        if (!helpNext.current) return
        helpNext.current = false
        onHelp()
      }}
      landing={landing}
    />
  )
}
