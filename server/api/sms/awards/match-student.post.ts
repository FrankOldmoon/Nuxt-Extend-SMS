import { and, eq, isNull, sql } from 'drizzle-orm'
import { db } from '~~/server/sdk'
import { requireDashboardAccess } from '~~/server/utils/auth'
import { toDataScopeActor } from '~~/server/utils/dashboard/crudService'
import { studentScopeConditions } from '~~/modules/sms/server/students'
import { smsClasses, smsStudents } from '~~/modules/sms/server/database/schema'

import variants from '~~/modules/sms/server/chineseNameVariants.json'

// Windows NLS traditional-to-simplified character pairs. Folding both names preserves
// all roster spellings when one simplified character has several traditional forms.
const traditional = Array.from(variants.traditional)
const simplified = Array.from(variants.simplified)
const characterMap = new Map(traditional.map((c, i) => [c, simplified[i]!] as const))
function normalizedName(name: string) {
  return name.normalize('NFKC').replace(/[\s,，.'’·-]/gu, '').toLowerCase()
}
function foldedName(name: string) {
  return Array.from(normalizedName(name), c => characterMap.get(c) ?? c).join('')
}

export default defineEventHandler(async (event) => {
  const { englishName = '', chineseName = '', mode } = await readBody(event) ?? {}
  if (!['create', 'update'].includes(mode) || [englishName, chineseName].some(n => typeof n !== 'string' || n.length > 160)) {
    throw createError({ statusCode: 400, message: 'Invalid student lookup' })
  }
  await requireDashboardAccess(event, 'studentAwards', mode)
  const ctx = await requireDashboardAccess(event, 'students', 'read')
  const actor = toDataScopeActor(ctx)
  if (!ctx.organization || !actor) throw createError({ statusCode: 403 })
  await enforceRateLimit(event, { keyPrefix: 'award-name-check', max: 90, windowMs: 60000, identifier: String(ctx.user.id) })
  const conditions = await studentScopeConditions(actor)
  const tenant = ctx.organization.tenantId
  const tenantFilter = tenant == null ? isNull(smsStudents.tenantId) : eq(smsStudents.tenantId, tenant)
  const names = {
    englishName: sql`coalesce(nullif(trim(${smsStudents.englishName}), ''), ${smsStudents.name})`,
    chineseName: sql`coalesce(nullif(trim(${smsStudents.chineseName}), ''), ${smsStudents.name})`
  }
  for (const [key, value, fold] of [
    ['englishName', englishName, false],
    ['chineseName', chineseName, false],
    ['chineseName', chineseName, true]
  ] as const) {
    const term = fold ? foldedName(value) : normalizedName(value)
    if (term.length < 2) continue
    const normalized = sql`lower(regexp_replace(normalize(${names[key]}, NFKC), '[[:space:],，.''’·-]', '', 'g'))`
    const column = fold ? sql`translate(${normalized}, ${variants.traditional}, ${variants.simplified})` : normalized
    const rows = await db.select({
      englishName: smsStudents.englishName, chineseName: smsStudents.chineseName, name: smsStudents.name,
      className: smsClasses.name, cardNumber: smsStudents.studentNo
    }).from(smsStudents).leftJoin(smsClasses, and(eq(smsClasses.id, smsStudents.classId),
      eq(smsClasses.organizationId, ctx.organization.id), isNull(smsClasses.deletedAt)))
      .where(and(...conditions, tenantFilter, sql`${column} = ${term}`))
      .orderBy(smsClasses.name, smsStudents.studentNo)
    if (rows.length) return { matchedBy: key, students: rows.map(({ name, ...student }) => ({
      ...student,
      equivalentChineseName: !!chineseName && foldedName(student.chineseName?.trim() || name) === foldedName(chineseName),
      [key]: student[key]?.trim() || name
    })) }
  }
  return { matchedBy: null, students: [] }
})
