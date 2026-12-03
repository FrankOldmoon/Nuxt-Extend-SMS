import { describe, expect, it } from 'vitest'
import { lessonParts, weeklySlots, type ScheduleRow } from '../app/utils/scheduleWeek'

const row = (id: number, period: string, time: string | null, weekday: number | null): ScheduleRow => ({
  id, period, time, weekday, detail: 'Music', owner: '8E', division: 'SD', file: 'Schedule.pdf', page: 1,
  classCode: '8E', start: null, end: null
})

describe('school timetable display', () => {
  it('aligns legacy and current times, sorting chronologically and preserving simultaneous lessons', () => {
    const { slots, unscheduled } = weeklySlots([
      row(3, '2', '9:20–10:00', 1), row(1, '1 8:35 - 9:15', null, 2),
      row(2, '1', '8:35–9:15', 2), row(4, '', null, null)
    ])
    expect(slots.map(x => x.period)).toEqual(['1', '2'])
    expect(slots[0]?.days.get(2)?.map(x => x.id)).toEqual([1, 2])
    expect(unscheduled.map(x => x.id)).toEqual([4])
  })
  it('keeps subject punctuation and original details available', () => {
    expect(lessonParts('Drama/AR/PL Ms Lee D403')).toEqual({ title: 'Drama/AR/PL', meta: 'Ms Lee D403' })
    expect(lessonParts('AI & STEAM G9D B503').title).toBe('AI & STEAM')
    expect(lessonParts('General Studies').title).toBe('General Studies')
  })
})
