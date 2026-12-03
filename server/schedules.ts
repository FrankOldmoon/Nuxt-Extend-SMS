import { and, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm'
import { createError } from 'h3'
import { db } from '../../../server/sdk'
import { canUseSms, requireSmsOrganization, type SmsActor } from './context'
import { smsStudents, smsScheduleRecords as r } from './database/schema'
import { scopedTimetableClassIds } from './timetable'
import { studentScopeConditions } from './students'
import { classCodeFromQuery } from './classSearch'

const kinds = ['calendar', 'class', 'teacher', 'student', 'room', 'subject', 'allocation', 'duty', 'staff', 'previous', 'archive', 'teaching-days']

async function scheduleFilters(actor: SmsActor, input: Record<string, unknown>) {
  const org = requireSmsOrganization(actor)
  if (!canUseSms(actor, 'read', 'timetable')) throw createError({ statusCode: 403, message: 'Timetable access required' })
  const kind = String(input.kind || 'calendar')
  if (!kinds.includes(kind)) throw createError({ statusCode: 400, message: 'Unknown schedule type' })
  const conditions = [eq(r.organizationId, org)]
  if (kind === 'teacher') {
    conditions.push(inArray(r.kind, ['teacher', 'previous']))
    const month = String(input.month || '')
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw createError({ statusCode: 400, message: 'Invalid month' })
    const edition = sql`(select max(e.edition_date) from sms_schedule_records e
      where e.organization_id = ${org} and e.division = ${r.division} and e.kind in ('teacher','previous')
      ${month ? sql`and e.edition_date >= ${month + '-01'}::date and e.edition_date < ${month + '-01'}::date + interval '1 month'` : sql``})`
    if (month || !input.date) conditions.push(sql`${r.editionDate} is not distinct from ${edition}`)
    if (month) conditions.push(sql`${r.editionDate} is not null`)
  } else {
    conditions.push(eq(r.kind, kind === 'student' ? 'class' : kind === 'duty' ? 'duty-class' : kind))
  }
  const calendar = kind === 'calendar' || kind === 'teaching-days'
  const scoped = calendar ? null : await scopedTimetableClassIds(actor)
  if (scoped !== null) {
    if (kind === 'class' || kind === 'student') {
      if (!scoped.length) return []
      conditions.push(inArray(r.classId, scoped))
    } else if (kind === 'teacher' || kind === 'previous') {
      conditions.push(eq(r.teacherUserId, actor.userId))
    } else return []
  }
  const query = String(input.query || '').trim().slice(0, 160)
  const classCode = kind === 'class' ? classCodeFromQuery(query) : undefined
  const literal = (value: string) => '%' + value.replace(/[\\%_]/g, '\\$&') + '%'
  if (kind === 'student') {
    if (!query) return []
    const visible = await studentScopeConditions(actor)
    const match = await db.selectDistinct({ classId: smsStudents.classId }).from(smsStudents)
      .where(and(...visible, isNull(smsStudents.deletedAt), or(eq(smsStudents.studentNo, query),
        eq(smsStudents.chineseName, query), ilike(smsStudents.englishName, query.replace(/[\\%_]/g, '\\$&')),
        ilike(smsStudents.name, query.replace(/[\\%_]/g, '\\$&')))))
    const ids = match.map(x => x.classId).filter((id): id is number => id !== null)
    if (!ids.length) return []
    if (ids.length > 1) throw createError({ statusCode: 400, message: 'Multiple classes match. Enter the student number.' })
    conditions.push(inArray(r.classId, ids))
  } else if (classCode) {
    conditions.push(ilike(r.classCode, classCode))
  } else if (query) {
    for (const token of query.split(/\s+/).filter(Boolean).slice(0, 12)) {
      conditions.push(ilike(r.searchText, literal(token)))
    }
  }
  if (input.date) {
    const date = String(input.date)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw createError({ statusCode: 400, message: 'Invalid date' })
    if (calendar) conditions.push(sql`${date}::date between ${r.startDate} and ${r.endDate}`)
    else if (kind === 'teacher') conditions.push(eq(r.editionDate, date))
    else throw createError({ statusCode: 400, message: 'Use weekday for recurring timetables' })
  }
  if (input.weekday) {
    const day = Number(input.weekday)
    if (!Number.isInteger(day) || day < 1 || day > 5) throw createError({ statusCode: 400, message: 'Invalid weekday' })
    conditions.push(eq(r.weekday, day))
  }
  return conditions
}

const scheduleColumns = { id: r.id, owner: r.owner, detail: r.detail, weekday: r.weekday, period: r.period,
  time: r.time, start: r.startDate, end: r.endDate, file: r.sourceFile, page: r.sourcePage,
  classCode: r.classCode, division: r.division, editionDate: r.editionDate }

export async function searchSchedules(actor: SmsActor, input: Record<string, unknown>) {
  const conditions = await scheduleFilters(actor, input)
  if (!conditions.length) return []
  const offset = Number(input.offset || 0)
  if (!Number.isSafeInteger(offset) || offset < 0) throw createError({ statusCode: 400, message: 'Invalid offset' })
  const rows = await db.select(scheduleColumns).from(r).where(and(...conditions))
    .orderBy(r.startDate, r.owner, r.weekday, r.id).limit(60).offset(offset)
  if (input.kind !== 'duty') return rows
  return rows.map((row) => {
    const dutyFields: Record<string, string> = JSON.parse(row.detail)
    const detail = Object.entries(dutyFields).map(([field, names]) => field + ' · ' + names).join('\n')
    return { ...row, dutyFields, detail }
  })
}

/** Select one complete source sheet rather than splitting its week across API row pages. */
export async function scheduleWeek(actor: SmsActor, input: Record<string, unknown>) {
  const conditions = await scheduleFilters(actor, input)
  if (!conditions.length) return { sheets: [], rows: [], selected: null }
  if (!['class', 'teacher', 'student', 'room', 'subject', 'previous'].includes(String(input.kind))) {
    throw createError({ statusCode: 400, message: 'A weekly timetable type is required' })
  }
  if (input.comparison === '1') {
    if (!['teacher', 'previous'].includes(String(input.kind)) || !String(input.query || '').trim()) return { sheets: [], rows: [], selected: null }
    conditions.push(eq(r.division, 'SD'))
  }
  const sheets = await db.selectDistinct({ owner: r.owner, division: r.division, file: r.sourceFile, page: r.sourcePage, editionDate: r.editionDate })
    .from(r).where(and(...conditions)).orderBy(r.division, r.owner, r.sourceFile, r.sourcePage)
  // Sheet selection is limited to the current actor's visible, filtered results.
  const selected = input.sheet ? sheets.find(sheet => JSON.stringify([sheet.file, sheet.page]) === input.sheet) : sheets[0]
  if (!selected) return { sheets, rows: [], selected: null }
  const rows = await db.select(scheduleColumns).from(r).where(and(...conditions,
    eq(r.sourceFile, selected.file), eq(r.sourcePage, selected.page), eq(r.owner, selected.owner))).orderBy(r.id)
  return { sheets, rows, selected }
}
