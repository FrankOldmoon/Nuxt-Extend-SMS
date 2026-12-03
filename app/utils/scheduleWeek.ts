export const weeklyKinds = ['class', 'student', 'teacher', 'room', 'subject', 'previous']
export interface ScheduleSheet { owner: string, division: string, file: string, page: number, editionDate?: string | null }
export interface ScheduleRow extends ScheduleSheet {
  dutyFields?: Record<string, string>
  id: number
  detail: string
  weekday: number | null
  period: string | null
  time: string | null
  start: string | null
  end: string | null
  classCode: string | null
}
export interface ScheduleWeek { sheets: ScheduleSheet[], selected: ScheduleSheet | null, rows: ScheduleRow[] }

function slot(row: ScheduleRow) {
  const legacy = row.period?.match(/^(.*?)\s+(\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2})$/)
  const period = legacy ? legacy[1]!.trim() : row.period || ''
  const time = row.time || legacy?.[2]?.replace(/\s*[-–]\s*/, '–') || ''
  const start = time.match(/^(\d+):(\d+)/)
  const minutes = start ? Number(start[1]) * 60 + Number(start[2]) : 1440 + (Number(period) || 0)
  return { period, time, minutes }
}

export function weeklySlots(entries: ScheduleRow[]) {
  const slots = new Map<string, ReturnType<typeof slot> & { days: Map<number, ScheduleRow[]> }>()
  const unscheduled: ScheduleRow[] = []
  for (const entry of entries) {
    if (!entry.weekday || !entry.period) {
      unscheduled.push(entry)
      continue
    }
    const value = slot(entry)
    const key = value.period + '|' + value.time
    const bucket = slots.get(key) ?? { ...value, days: new Map<number, ScheduleRow[]>() }
    const lessons = bucket.days.get(entry.weekday) ?? []
    lessons.push(entry)
    bucket.days.set(entry.weekday, lessons)
    slots.set(key, bucket)
  }
  return { slots: [...slots.values()].sort((a, b) => a.minutes - b.minutes), unscheduled }
}

// Imported cells retain the original wording. Split only at recognizable metadata boundaries.
export function lessonParts(detail: string) {
  const split = detail.search(/\s+(?=(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z]|G\d{1,2}[A-Z]\b|[A-Z]\d{3}\b)/)
  return split > 0 ? { title: detail.slice(0, split), meta: detail.slice(split).trim() } : { title: detail, meta: '' }
}
export function lessonTone(title: string) {
  let hash = 0
  for (const ch of title) hash = (31 * hash + ch.charCodeAt(0)) >>> 0
  return hash % 6
}
