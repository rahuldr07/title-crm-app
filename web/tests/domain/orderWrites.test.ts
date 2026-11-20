import { describe, expect, it } from 'vitest'
import { addOrder, openExceptions, orderAsEdited, orderById, workingOn } from '@/domain/orders/orders'
import { addCost, addDoc, undoAssignment, addNote, finishStage, setAssignee, setDoc, setOrderField } from '@/domain/orders/orderWrites'
import { ORDERS } from '@/data/production'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const LEAD = { id: 'sk', r: 'lead', n: 'Ashok S' }
const person = (id: string) => ({ id, r: 'staff', n: id })

const order = must(ORDERS.find((o) => o.a.Search && o.a['Search QC']), 'a seeded order with a searcher and a checker')
const edited = () => orderAsEdited(must(orderById(order.id), 'the order'))
const onIt = () => must(Object.values(order.a).find(Boolean), 'someone on the order')
const offIt = () => must(['us', 'jr', 'sm', 'pd', 'nb'].find((id) => !Object.values(order.a).includes(id)), 'someone off the order')

describe('writing to an order', () => {
  it('refuses a person who is not on it and does not see every order', () => {
    const stranger = person(offIt())
    expect(setOrderField(stranger, order.id, 'nr', 'Someone Else')).toMatch(/not assigned to you/)
    expect(addNote(stranger, order.id, 'hello')).toMatch(/not assigned to you/)
    expect(edited().nr).toBeUndefined()
  })

  it('lets the person holding the stage it is on add a note', () => {
    const holder = must(order.stt === 'search' ? order.a.Search : order.a['Search QC'], 'the stage holder')
    expect(addNote(person(holder), order.id, 'Chain looks clean')).toBeNull()
  })

  it('holds assigning to “assign”, costs to “pricing” and new orders to “all”', () => {
    const worker = person(onIt())
    expect(setAssignee(worker, order.id, 'Typing', 'us')).toMatch(/needs permission to assign work/)
    expect(addCost(person(offIt()), order.id, 'Copy fee', 5)).toMatch(/holds the stage the order is on/)
    expect(addOrder(worker, { ...order, id: 'NEW-X' })).toMatch(/needs permission to see every order/)
    expect(addCost(ADMIN, order.id, 'Copy fee', 5)).toBeNull()
  })

  it('refuses self-review at the write, in either direction', () => {
    const a = edited().a
    const searcher = must(a.Search, 'a searcher')
    expect(setAssignee(LEAD, order.id, 'Search QC', searcher)).toMatch(/check their own work/)
    const qc = must(a['Search QC'], 'a checker')
    expect(setAssignee(LEAD, order.id, 'Search', qc)).toMatch(/check their own work/)
  })

  it('lets only the stage’s owner, or someone who assigns work, finish it', () => {
    expect(setOrderField(ADMIN, order.id, 'stt', 'search')).toBeNull()
    const owner = must(edited().a.Search, 'a searcher')
    const other = person(must(['us', 'jr', 'sm', 'pd', 'nb'].find((id) => id !== owner), 'another person'))
    expect(finishStage(other, order.id)).toMatchObject({ done: false })
    expect(finishStage(person(owner), order.id)).toMatchObject({ done: true, from: 'Search' })
  })
})

describe('what a person on an order may change', () => {
  const ID = '4192033-2'
  const UMA = { id: 'us', r: 'staff', n: 'Uma Sankar' }
  const JP = { id: 'jr', r: 'staff', n: 'JP Ramesh' }
  const now = () => orderAsEdited(must(orderById(ID), ID))
  const seeded = must(ORDERS.find((o) => o.id === ID), ID)

  it('keeps the order’s header — product, borrower, address, loan amount — to someone who sees every order', () => {
    for (const actor of [UMA, JP]) {
      expect(setOrderField(actor, ID, 'pr', 'FS+')).toMatch(/needs permission to see every order/)
      expect(setOrderField(actor, ID, 'bw', 'QA Borrower')).toMatch(/needs permission to see every order/)
      expect(setOrderField(actor, ID, 'ad', '1 Elsewhere')).toMatch(/needs permission to see every order/)
      expect(setOrderField(actor, ID, 'la', '1')).toMatch(/needs permission to see every order/)
    }
    expect(now().pr).toBe(seeded.pr)
    expect(now().due).toEqual(seeded.due)
    expect(setOrderField(LEAD, ID, 'bw', 'QA Borrower')).toBeNull()
    expect(setOrderField(ADMIN, ID, 'pr', 'FS+')).toBeNull()
  })

  it('refuses the searcher notes, documents and findings once the order has moved on to someone else’s stage, and names whose', () => {
    const why = /Search QC, which is JP Ramesh’s/
    expect(addNote(UMA, ID, 'late thought')).toMatch(why)
    expect(addDoc(UMA, ID)).toMatch(why)
    expect(setDoc(UMA, ID, 'd1', 'kind', 'Deed')).toMatch(why)
    expect(setOrderField(UMA, ID, 'vs', 'John Doe')).toMatch(why)
    expect(setOrderField(UMA, ID, 'ld', 'Lot 4')).toMatch(why)
    expect(setOrderField(UMA, ID, 'nr', 'Doe')).toMatch(why)
    expect(now().vs).toBeUndefined()
  })

  it('lets whoever holds the stage it is on add notes, documents and findings', () => {
    expect(addNote(JP, ID, 'checked')).toBeNull()
    expect(addDoc(JP, ID)).toBeNull()
    expect(setOrderField(JP, ID, 'vs', 'John Doe')).toBeNull()
    expect(setOrderField(JP, ID, 'ld', 'Lot 4')).toBeNull()
    expect(now()).toMatchObject({ vs: 'John Doe', ld: 'Lot 4' })
  })
})

describe('placing an exception by hand', () => {
  const held = must(openExceptions()[0], 'an exception')

  it('records the reason on the order history, and undoing reopens the exception', () => {
    const before = openExceptions().length
    const who = 'us'
    expect(setAssignee(LEAD, held.o.id, held.stage, who, { overTarget: true, reason: 'Only she has worked this county' })).toBeNull()
    expect(openExceptions().length).toBe(before - 1)
    const last = workingOn(held.o.id).events.at(-1)
    expect(last?.detail).toMatch(/Only she has worked this county$/)
    expect(undoAssignment(LEAD, held.o.id, held.stage, who, null)).toBeNull()
    expect(openExceptions().length).toBe(before)
  })

  it('refuses an undo once somebody else holds the stage, and leaves their placement alone', () => {
    const before = openExceptions().length
    expect(setAssignee(LEAD, held.o.id, held.stage, 'us', { overTarget: true })).toBeNull()
    expect(setAssignee(LEAD, held.o.id, held.stage, 'jr', { overTarget: true })).toBeNull()
    expect(undoAssignment(LEAD, held.o.id, held.stage, 'us', null)).toMatch(/Already reassigned to/)
    expect(openExceptions().length).toBe(before - 1)
    expect(setAssignee(LEAD, held.o.id, held.stage, null)).toBeNull()
  })
})

describe('a QC holder sending work back', () => {
  const qc = must(order.a['Search QC'], 'the Search QC holder')
  const searcher = must(order.a.Search, 'the searcher')

  it('may send Search work back to the searcher with a reason, and not without one', () => {
    const o = must(ORDERS.find((x) => x.stt === 'sq' && x.a.Search && x.a['Search QC']), 'an order on Search QC')
    const holder = person(must(o.a['Search QC'], 'the QC'))
    expect(setOrderField(holder, o.id, 'stt', 'search')).toMatch(/needs a reason/)
    expect(setOrderField(holder, o.id, 'stt', 'search', 'Parcel number is wrong, page 2')).toBeNull()
    expect(orderAsEdited(must(orderById(o.id), 'the order')).stt).toBe('search')
    expect(searcher).toBeTruthy()
    expect(qc).toBeTruthy()
  })

  it('may not send it anywhere further back or to someone else’s stage', () => {
    const o = must(ORDERS.find((x) => x.stt === 'sq' && x.a['Search QC']), 'an order on Search QC')
    const holder = person(must(o.a['Search QC'], 'the QC'))
    expect(setOrderField(holder, o.id, 'stt', 'canc', 'no')).toMatch(/needs permission/)
  })
})
