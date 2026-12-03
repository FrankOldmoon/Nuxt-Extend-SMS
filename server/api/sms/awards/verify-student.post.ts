import { requireDashboardAccess } from '~~/server/utils/auth'
import { awardStudentExists } from '~~/modules/sms/server/awardRoster'

export default defineEventHandler(async (event) => {
  const { cardNumber, mode } = await readBody(event) ?? {}
  if (!['create', 'update'].includes(mode) || typeof cardNumber !== 'string' || !/^202\d{5}$/.test(cardNumber)) {
    throw createError({ statusCode: 400, message: 'Invalid student card number or operation' })
  }
  const ctx = await requireDashboardAccess(event, 'studentAwards', mode)
  if (!ctx.organization) throw createError({ statusCode: 403 })
  await enforceRateLimit(event, { keyPrefix: 'award-student-check', max: 90, windowMs: 60000, identifier: String(ctx.user.id) })
  return { found: await awardStudentExists(cardNumber, ctx.organization.id, ctx.organization.tenantId) }
})
