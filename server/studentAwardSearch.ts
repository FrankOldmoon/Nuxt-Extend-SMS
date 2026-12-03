import { and, desc, eq, ilike, isNull, or } from 'drizzle-orm'
import { db, type CapabilityDefinition } from '../../../server/sdk'
import { canUseSms, requireSmsOrganization, type SmsActor } from './context'
import { smsStudentAwards as awards } from './database/schema'

export function findStudentAwards(scope: { organizationId: number, tenantId?: number | null }, options: { cardNumber?: string, query?: string, offset?: number, limit: number }) {
  const criteria = [eq(awards.organizationId, scope.organizationId), isNull(awards.deletedAt),
    scope.tenantId == null ? isNull(awards.tenantId) : eq(awards.tenantId, scope.tenantId)]
  if (options.cardNumber) criteria.push(eq(awards.cardNumber, options.cardNumber))
  if (options.query) {
    const pattern = '%' + options.query.replace(/[\\%_]/g, char => '\\' + char) + '%'
    criteria.push(or(...[awards.chineseName, awards.englishName, awards.competition, awards.award, awards.className, awards.cardNumber]
      .map(column => ilike(column, pattern)))!)
  }
  return db.select({ id: awards.id, cardNumber: awards.cardNumber, chineseName: awards.chineseName,
    englishName: awards.englishName, competition: awards.competition, award: awards.award, resultDate: awards.resultDate })
    .from(awards).where(and(...criteria)).orderBy(desc(awards.id)).offset(options.offset ?? 0).limit(options.limit)
}

export const studentAwardSearch: CapabilityDefinition<SmsActor, unknown> = {
  id: 'sms.awards.search', title: '查询学生获奖记录', resource: 'awards', moduleId: 'sms',
  description: 'Search the student awards register by student card number, name, contest, or award. Use this when asked who won or to locate a record for editing. Empty input lists recent awards.',
  operation: 'query', riskLevel: 'low', permission: 'sms.awards.read',
  authorize: actor => canUseSms(actor, 'read', 'awards'),
  schema: input => !!input && typeof input === 'object' && !Array.isArray(input),
  inputJsonSchema: { type: 'object', properties: { cardNumber: { type: 'string' }, query: { type: 'string' } }, additionalProperties: false },
  execute: (input, actor) => {
    const { cardNumber, query } = input as { cardNumber?: string, query?: string }
    return findStudentAwards({ organizationId: requireSmsOrganization(actor), tenantId: actor.tenantId },
      { cardNumber: cardNumber?.trim(), query: query?.trim(), limit: 50 })
  },
  resultView: { kind: 'table', maxRows: 50, columns: [
    { key: 'id', label: '序号' }, { key: 'cardNumber', label: '学生证编号（8位）' },
    { key: 'chineseName', label: '中文姓名' }, { key: 'englishName', label: '英文姓名' },
    { key: 'competition', label: '活动／比赛名称' }, { key: 'award', label: '奖项或名次（按官方证书）' }
  ] },
  summarize: rows => Array.isArray(rows) && rows.length ? `找到 ${rows.length} 条获奖记录` : '没有匹配的获奖记录'
}
