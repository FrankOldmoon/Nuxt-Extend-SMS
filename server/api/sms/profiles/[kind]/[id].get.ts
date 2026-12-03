import { authorize } from '~~/server/sdk'
import { requireDashboardAccess } from '~~/server/utils/auth'
import { enrichFileFields, getById, toDataScopeActor } from '~~/server/utils/dashboard/crudService'
import { getExposedTableMeta } from '~~/server/utils/dashboard/tables'
import { canUseSms } from '~~/modules/sms/server/context'
import { linkedRows, profileTables, type ProfileKind } from '~~/modules/sms/server/profileLinks'

const targets: Record<ProfileKind, ProfileKind[]> = {
  classes: ['teachers', 'students'], teachers: ['classes'], students: ['classes', 'studentAwards'], studentAwards: []
}

export default defineEventHandler(async (event) => {
  const kind = getRouterParam(event, 'kind') as ProfileKind
  const id = Number(getRouterParam(event, 'id'))
  if (!Object.hasOwn(profileTables, kind) || !Number.isSafeInteger(id) || id < 1) throw createError({ statusCode: 404 })
  const ctx = await requireDashboardAccess(event, kind, 'read')
  const actor = toDataScopeActor(ctx)
  if (!actor || !ctx.organization) throw createError({ statusCode: 403 })
  const meta = getExposedTableMeta(kind)!
  const row = await getById(meta, id, actor)
  if (!row || row.deletedAt || row.organizationId !== actor.organizationId || row.tenantId !== actor.tenantId) {
    throw createError({ statusCode: 404 })
  }
  const query = getQuery(event)
  const groups = targets[kind].filter(target => authorize(actor, {
    table: target, action: 'read', permissions: getExposedTableMeta(target)!.permissions
  }).allowed)
  if (query.target !== undefined) {
    const target = query.target as ProfileKind
    const page = Number(query.page ?? 1)
    if (!groups.includes(target)) throw createError({ statusCode: 404 })
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw createError({ statusCode: 400 })
    return linkedRows(kind, target, id, actor, page, canUseSms(actor, 'read', 'timetable'))
  }
  const [item] = await enrichFileFields(meta, [row])
  const fields = meta.fields.filter(f => f.showInDetail && Object.hasOwn(item, f.key) && f.key !== 'deletedAt')
  const values = Object.fromEntries(fields.map(f => [f.key, item[f.key]]))
  return { label: String(row.name || row.competition || id), fields, values, groups }
})
