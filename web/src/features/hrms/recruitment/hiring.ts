import { CANDIDATES, HIRESTAGES, OPENINGS } from '@/data/hrms'
import { createStore, useStore } from '@/shared/lib/store'
import type { Candidate, HireStage, Opening, Person } from '@/data/types'
import { refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import { saveStaff, whoName } from '@/domain/people/roster'
import { nextId } from '@/shared/lib/ids'
import { now } from '@/shared/lib/clock'
import { toIst, usDate } from '@/shared/lib/format'

const HIRING_CAPABILITY = 'people'

const hiringRefusal = (actor: Actor) => refusal(actor, HIRING_CAPABILITY, 'Changing the hiring board')

interface Board {
  candidates: Candidate[]
  openings: Opening[]
}

const store = createStore<Board>({ candidates: CANDIDATES, openings: OPENINGS })

export const useBoard = (): Board => useStore(store)
export const currentBoard = (): Board => store.get()

export const nextStage = (stage: HireStage): HireStage | null =>
  HIRESTAGES[HIRESTAGES.indexOf(stage) + 1] ?? null

export function moveCandidate(actor: Actor, id: string): string | null {
  const refused = hiringRefusal(actor)
  if (refused) return refused
  const c = currentBoard().candidates.find((x) => x.id === id)
  if (c && nextStage(c.stage) === 'Joined') return 'Joining creates a staff record — use Mark joined.'
  store.update((board) => ({
    ...board,
    candidates: board.candidates.map((c) => {
      if (c.id !== id) return c
      const next = nextStage(c.stage)
      return next ? { ...c, stage: next } : c
    }),
  }))
  return null
}

const joinProblem = (c: Candidate | undefined): string | null =>
  !c
    ? 'That candidate is no longer on the board.'
    : c.staff
      ? `${c.n} already joined as ${whoName(c.staff)}.`
      : c.stage === 'Verification'
        ? null
        : `Only a candidate past Verification can join — ${c.n} is at ${c.stage}.`

export function joinCandidate(actor: Actor, id: string, person: Person): Saved {
  const refused = hiringRefusal(actor) ?? joinProblem(currentBoard().candidates.find((c) => c.id === id))
  if (refused) return { id: null, refused }
  const saved = saveStaff(actor, person)
  if (saved.id === null) return saved
  const staff = saved.id
  store.update((board) => ({
    ...board,
    candidates: board.candidates.map((c) => (c.id === id ? { ...c, stage: 'Joined', staff } : c)),
  }))
  return saved
}

export const joinDraft = (c: Candidate, openings: readonly Opening[]): Partial<Person> => ({
  n: c.n,
  dep: openings.filter((o) => o.id === c.job).map((o) => o.dep),
  doj: usDate(toIst(now())),
})

export type OpeningDraft = Omit<Opening, 'id' | 'open'>

const seatsProblem = (n: number): string | null =>
  !Number.isInteger(n) || n < 1 ? 'At least one seat.' : n > 50 ? `${n} seats in one opening is almost certainly a typo.` : null

export function openingProblems(d: Pick<OpeningDraft, 'title' | 'n' | 'why'>): { field: 'title' | 'seats' | 'why'; message: string }[] {
  const found = [
    ['title', d.title.trim() ? null : 'A title — it is what a candidate applies to.'],
    ['seats', seatsProblem(d.n)],
    ['why', d.why.trim() ? null : 'The reason. Whoever approves this did not feel the pressure that caused it.'],
  ] as const
  return found.flatMap(([field, message]) => (message ? [{ field, message }] : []))
}

export function addOpening(actor: Actor, draft: OpeningDraft): Saved {
  const refused = hiringRefusal(actor) ?? openingProblems(draft)[0]?.message
  if (refused) return { id: null, refused }
  const id = nextId('J', store.get().openings.map((o) => o.id))
  const opening: Opening = { ...draft, id, title: draft.title.trim(), why: draft.why.trim(), open: now() }
  store.update((board) => ({ ...board, openings: [opening, ...board.openings] }))
  return { id, refused: null }
}
