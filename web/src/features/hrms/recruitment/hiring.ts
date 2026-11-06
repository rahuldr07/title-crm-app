import { CANDIDATES, HIRESTAGES, OPENINGS } from '@/data/hrms'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import type { Candidate, CandidateOut, HireStage, Opening, Person } from '@/data/types'
import { refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import { saveStaff, whoName } from '@/domain/people/roster'
import { nextId } from '@/shared/lib/ids'
import { now } from '@/shared/lib/clock'
import { daysSince, toIst, usDate } from '@/shared/lib/format'

const HIRING_CAPABILITY = 'people'

const hiringRefusal = (actor: Actor) => refusal(actor, HIRING_CAPABILITY, 'Changing the hiring board')

interface Board {
  candidates: Candidate[]
  openings: Opening[]
  moved: Record<string, Date>
}

const store = persistedStore<Board>('hiring', { candidates: CANDIDATES, openings: OPENINGS, moved: {} })

export const useBoard = (): Board => useStore(store)
export const currentBoard = (): Board => store.get()

export const nextStage = (stage: HireStage): HireStage | null =>
  HIRESTAGES[HIRESTAGES.indexOf(stage) + 1] ?? null

export const prevStage = (stage: HireStage): HireStage | null => HIRESTAGES[HIRESTAGES.indexOf(stage) - 1] ?? null

const outProblem = (c: Candidate): string | null =>
  c.out ? `${c.n} ${c.out.k === 'rejected' ? 'was rejected' : 'withdrew'}. Reopen them first.` : null

export function stageMoveRefusal(c: Candidate, to: string): string | null {
  if (c.staff) return `${c.n} has joined and is on the staff roster.`
  const out = outProblem(c)
  if (out) return out
  const near = [prevStage(c.stage), nextStage(c.stage)]
  if (near.includes(to as HireStage)) return null
  const named = near.filter(Boolean).join(' and ')
  return `Candidates move one stage at a time. ${c.n} is at ${c.stage}, so the stage${near.every(Boolean) ? 's' : ''} next to it ${near.every(Boolean) ? 'are' : 'is'} ${named}.`
}

const setStage = (id: string, stage: HireStage) =>
  store.update((board) => ({
    ...board,
    candidates: board.candidates.map((c) => (c.id === id ? { ...c, stage } : c)),
    moved: { ...board.moved, [id]: now() },
  }))

const enteredStage = (c: Pick<Candidate, 'id' | 'at'>, moved: Record<string, Date>): Date => moved[c.id] ?? c.at

export const inStage = (c: Pick<Candidate, 'id' | 'at' | 'stage'>, moved: Record<string, Date>): string => {
  const days = daysSince(enteredStage(c, moved))
  if (moved[c.id] || c.stage === 'Applied') return days ? `${days}d in ${c.stage}` : `In ${c.stage} since today`
  return days ? `Applied ${days}d ago` : 'Applied today'
}

export const oldestFirst = <T extends Pick<Candidate, 'id' | 'at'>>(list: readonly T[], moved: Record<string, Date>): T[] =>
  [...list].sort((a, b) => enteredStage(a, moved).getTime() - enteredStage(b, moved).getTime())

const patch = (id: string, change: (c: Candidate) => Candidate) =>
  store.update((board) => ({ ...board, candidates: board.candidates.map((c) => (c.id === id ? change(c) : c)) }))

const findCandidate = (id: string) => currentBoard().candidates.find((x) => x.id === id)
const GONE = 'That candidate is no longer on the board.'

export function moveCandidate(actor: Actor, id: string): string | null {
  const refused = hiringRefusal(actor)
  if (refused) return refused
  const c = findCandidate(id)
  if (!c) return GONE
  const out = outProblem(c)
  if (out) return out
  const next = nextStage(c.stage)
  if (next === 'Joined') return 'Joining creates a staff record — use Mark joined.'
  if (next) setStage(id, next)
  return null
}

export function moveBack(actor: Actor, id: string): string | null {
  const refused = hiringRefusal(actor)
  if (refused) return refused
  const c = findCandidate(id)
  if (!c) return GONE
  if (c.staff) return `${c.n} has joined and is on the staff roster.`
  const out = outProblem(c)
  if (out) return out
  const prev = prevStage(c.stage)
  if (!prev) return `${c.n} is at ${c.stage}, the first stage.`
  setStage(id, prev)
  return null
}

export function closeCandidate(actor: Actor, id: string, k: CandidateOut['k'], why: string): string | null {
  const refused = hiringRefusal(actor)
  if (refused) return refused
  const c = findCandidate(id)
  if (!c) return GONE
  if (c.staff) return `${c.n} has joined and is on the staff roster.`
  const out = outProblem(c)
  if (out) return out
  if (!why.trim()) return 'A reason. It stays on the candidate’s record.'
  patch(id, (x) => ({ ...x, out: { k, why: why.trim(), by: whoName(actor.id), at: now() } }))
  return null
}

export function reopenCandidate(actor: Actor, id: string): string | null {
  const refused = hiringRefusal(actor)
  if (refused) return refused
  const c = findCandidate(id)
  if (!c) return GONE
  if (!c.out) return `${c.n} is still in the pipeline.`
  patch(id, ({ out: _out, ...rest }) => rest)
  return null
}

export const freeSeats = (o: Opening, candidates: readonly Candidate[]): number =>
  Math.max(0, o.n - candidates.filter((c) => c.job === o.id && c.staff).length)

const seatProblem = (c: Candidate): string | null => {
  const board = currentBoard()
  const o = board.openings.find((x) => x.id === c.job)
  if (!o || freeSeats(o, board.candidates) > 0) return null
  return `${o.title} has ${o.n} seat${o.n === 1 ? '' : 's'} and ${o.n === 1 ? 'it is' : 'all are'} filled. Raise a new opening for another seat before ${c.n} can join.`
}

const joinProblem = (c: Candidate | undefined): string | null =>
  !c
    ? GONE
    : outProblem(c) ?? (c.staff
      ? `${c.n} already joined as ${whoName(c.staff)}.`
      : c.stage === 'Verification'
        ? seatProblem(c)
        : `Only a candidate past Verification can join — ${c.n} is at ${c.stage}.`)

export const joinRefusal = (id: string): string | null => joinProblem(currentBoard().candidates.find((c) => c.id === id))

export function joinCandidate(actor: Actor, id: string, person: Person): Saved {
  const refused = hiringRefusal(actor) ?? joinProblem(currentBoard().candidates.find((c) => c.id === id))
  if (refused) return { id: null, refused }
  const saved = saveStaff(actor, person)
  if (saved.id === null) return saved
  const staff = saved.id
  patch(id, (c) => ({ ...c, stage: 'Joined', staff }))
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

export type CandidateDraft = Pick<Candidate, 'job' | 'n' | 'exp' | 'src' | 'note'>

export function candidateProblems(d: CandidateDraft, openings: readonly Opening[]): { field: 'n' | 'job' | 'exp' | 'src'; message: string }[] {
  const found = [
    ['n', d.n.trim() ? null : 'Their name, as on their CV.'],
    ['job', openings.some((o) => o.id === d.job) ? null : 'Choose the opening they applied for.'],
    ['exp', Number.isFinite(d.exp) && d.exp >= 0 && d.exp <= 50 ? null : 'Years of experience, from 0 to 50.'],
    ['src', d.src.trim() ? null : 'Where they came from, such as Naukri or a referral.'],
  ] as const
  return found.flatMap(([field, message]) => (message ? [{ field, message }] : []))
}

export function addCandidate(actor: Actor, draft: CandidateDraft): Saved {
  const refused = hiringRefusal(actor) ?? candidateProblems(draft, store.get().openings)[0]?.message
  if (refused) return { id: null, refused }
  const id = nextId('C', store.get().candidates.map((c) => c.id))
  const c: Candidate = { ...draft, id, n: draft.n.trim(), src: draft.src.trim(), note: draft.note.trim(), stage: 'Applied', at: now() }
  store.update((board) => ({ ...board, candidates: [c, ...board.candidates] }))
  return { id, refused: null }
}
