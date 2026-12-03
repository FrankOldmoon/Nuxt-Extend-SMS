import { getById, toDataScopeActor } from '~~/server/utils/dashboard/crudService'
import { getExposedTableMeta } from '~~/server/utils/dashboard/tables'
import { requireDashboardAccess } from '~~/server/utils/auth'
import { findStudentAwards } from '~~/modules/sms/server/studentAwardSearch'

export default defineEventHandler(async (event) => {
  const ctx = await requireDashboardAccess(event, 'students', 'read')
  await requireDashboardAccess(event, 'studentAwards', 'read')
  const id = Number(getRouterParam(event, 'id'))
  const offset = Number(getQuery(event).offset ?? 0)
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(offset) || offset < 0) throw createError({ statusCode: 400 })
  const student = await getById<{ studentNo: string, organizationId: number, tenantId: number | null, deletedAt: unknown }>(
    getExposedTableMeta('students')!, id, toDataScopeActor(ctx))
  if (!student || student.deletedAt || !ctx.organization || student.organizationId !== ctx.organization.id) throw createError({ statusCode: 404 })
  const rows = await findStudentAwards(student, { cardNumber: student.studentNo, offset, limit: 11 })
  return { rows: rows.slice(0, 10), more: rows.length > 10 }
})
