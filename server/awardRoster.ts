import { and, eq, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import { db } from '../../../server/sdk'
import type { CrudTransaction } from '../../../server/utils/dashboard/crudMutation'
import { smsStudents } from './database/schema'

export async function awardStudentExists(card: string, org: number, tenant: number | null, tx?: CrudTransaction) {
  const query = (tx ?? db).select({ id: smsStudents.id }).from(smsStudents).where(and(
    eq(smsStudents.organizationId, org), tenant == null ? isNull(smsStudents.tenantId) : eq(smsStudents.tenantId, tenant),
    eq(smsStudents.studentNo, card), isNull(smsStudents.deletedAt)
  )).limit(1)
  const rows = await (tx ? query.for('share') : query)
  return rows.length === 1
}

export async function validateAwardStudent(row: Record<string, unknown>, tx: CrudTransaction) {
  if (!await awardStudentExists(String(row.cardNumber), Number(row.organizationId), row.tenantId == null ? null : Number(row.tenantId), tx)) {
    throw createError({ statusCode: 422, message: '本校名册中查不到这个学号。请核对学号；如学生尚未加入，请先补录学生档案。', data: { code: 'AWARD_STUDENT_NOT_FOUND' } })
  }
}
