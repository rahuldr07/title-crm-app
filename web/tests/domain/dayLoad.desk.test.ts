import { describe, expect, it } from 'vitest'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { personById } from '@/domain/people/roster'
import { must } from './must'

describe('what is on a person’s desk', () => {
  it('counts the stages carried in from earlier days, as the target does', () => {
    const uma = must(personById('us'), 'Uma')
    const day = dayLoadOf(uma)
    expect(day.carried).toBeGreaterThan(0)
    expect(day.onDesk).toBe(day.carried + day.given - day.done)
    expect(day.done + day.onDesk).toBe(day.load)
  })

  it('reads zero once everything given and carried is finished', () => {
    const day = dayLoadOf({ id: 'nobody', cap: 10, open: 0 }, [])
    expect(day).toMatchObject({ onDesk: 0, load: 0, room: 10 })
  })
})
