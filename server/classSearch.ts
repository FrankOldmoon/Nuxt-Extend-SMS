import { and, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm'
import { db } from '../../../server/sdk'
import { smsClasses, smsStudents } from './database/schema'

const gradeNames = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']

export function classCodeFromQuery(query: string): string | undefined {
  const value = query.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
  const match = /^([1-9]|1[0-2]|[一二三四五六七八九十]|十一|十二)(?:年[级級])?([A-Z])班?$/.exec(value)
  if (!match) return undefined
  const grade = Number(match[1]) || gradeNames.indexOf(match[1]!) + 1
  return String(grade) + match[2]
}

export function classSearchCondition(query: string) {
  const code = classCodeFromQuery(query)
  if (!code) return undefined
  return or(ilike(smsClasses.name, code), sql`upper(${smsClasses.sourceData}->>'code') = ${code}`)
}

export function studentClassSearchCondition(query: string) {
  const byClass = classSearchCondition(query)
  if (!byClass) return undefined
  return inArray(smsStudents.classId, db.select({ id: smsClasses.id }).from(smsClasses)
    .where(and(byClass, eq(smsClasses.organizationId, smsStudents.organizationId), isNull(smsClasses.deletedAt))))
}
