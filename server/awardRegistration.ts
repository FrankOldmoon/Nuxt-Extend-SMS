import { createHash } from 'node:crypto'
import { createError } from 'h3'
import type { CapabilityDefinition } from '../../../server/sdk'
import { canUseSms, type SmsActor } from './context'
import { awardSheets } from '../shared/awardSheets'

const properties = Object.fromEntries(awardSheets.flatMap(sheet => sheet.columns
  .filter(col => !['id', 'certificate', 'photo'].includes(col.key))
  .map(col => [col.key, { type: 'string', description: col.header }])))

export const awardRegistration: CapabilityDefinition<SmsActor, unknown> = {
  id: 'sms.awards.register', title: '获奖登记', moduleId: 'sms', resource: 'awards',
  description: 'Open an editable award registration form for any subject. Register student awards or school trophies. Partial or empty input is valid. Use only details the teacher supplied.',
  permission: 'sms.awards.create', operation: 'command', riskLevel: 'medium', approval: 'confirm',
  authorize: actor => canUseSms(actor, 'create', 'awards'),
  schema: value => !!value && typeof value === 'object' && !Array.isArray(value),
  inputJsonSchema: { type: 'object', additionalProperties: false, properties: {
    table: { type: 'string', enum: ['studentAwards', 'schoolTrophies'] }, ...properties
  } },
  form: { fields: [], submitLabel: '确认登记' },
  preview: () => ({ summary: '请核对获奖登记表。' }),
  execute: async (input, actor) => {
    const draft = actor.confirmedDraft
    if (!draft) throw createError({ statusCode: 409, message: 'Confirm the award registration form first' })
    const data = input as Record<string, unknown>
    const sheet = awardSheets.find(s => s.table === (data.table ?? 'studentAwards'))
    if (!sheet) throw createError({ statusCode: 400, message: 'Unknown award table' })
    const { requireDashboardAccess } = await import('../../../server/utils/auth')
    const { authorizeFileRequest } = await import('../../../server/utils/fileRequest')
    const { getExposedTableMeta } = await import('../../../server/utils/dashboard/tables')
    const { toDataScopeActor } = await import('../../../server/utils/dashboard/crudService')
    const { writeDashboardRecord } = await import('../../../server/utils/dashboard/writeDashboardRecord')
    const ctx = await requireDashboardAccess(draft.event, sheet.table, 'create')
    const meta = getExposedTableMeta(sheet.table)
    if (!meta) throw createError({ statusCode: 404, message: 'Award table unavailable' })
    const body: Record<string, unknown> = {}
    for (const { key } of sheet.columns) {
      if (key === 'id' || data[key] == null || data[key] === '') continue
      if (typeof data[key] !== 'string') throw createError({ statusCode: 400, message: 'Invalid award field' })
      body[key] = data[key]
      if (key === 'certificate' || key === 'photo') await authorizeFileRequest(draft.event, data[key] as string)
    }
    // Retries of the same confirmed draft share the dashboard's transactional receipt.
    const hex = createHash('sha256').update('sms.awards.register/' + draft.id).digest('hex')
    const key = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-')
    const written = await writeDashboardRecord(draft.event, meta, toDataScopeActor(ctx), body, undefined, key)
    return { recordId: Number(written.item?.id ?? written.recordId) }
  },
  summarize: () => '获奖记录已保存。'
}
