import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModuleApiRouter, ToolRegistry, UiRegistry } from '../../../server/core/moduleSdk'
import { buildCapabilityResultTable } from '../../../server/core/capability'
import { buildResultComponentDirective, resolveToolResultComponent } from '../../../server/core/componentBlock'
import { smsCapabilities } from '../server/capabilities'
import { registerSmsModule } from '../register'
import { searchStudents } from '../server/students'
import { listTeachers } from '../server/teachers'
import { listClasses } from '../server/academics'
import { listAttendanceRoster } from '../server/attendance'
import type { SmsActor } from '../server/context'

vi.mock('../server/students', async importOriginal => ({ ...await importOriginal<typeof import('../server/students')>(), searchStudents: vi.fn(async () => []) }))
vi.mock('../server/teachers', async importOriginal => ({ ...await importOriginal<typeof import('../server/teachers')>(), listTeachers: vi.fn(async () => []) }))
vi.mock('../server/academics', async importOriginal => ({ ...await importOriginal<typeof import('../server/academics')>(), listClasses: vi.fn(async () => []) }))
vi.mock('../server/attendance', async importOriginal => ({ ...await importOriginal<typeof import('../server/attendance')>(), listAttendanceRoster: vi.fn() }))

const actor: SmsActor = { userId: 1, roleName: 'admin', permissions: ['*'], organizationId: 1, tenantId: 1 }
const ui = new UiRegistry<unknown, unknown>()
const capability = (id: string) => smsCapabilities.find(item => item.id === id)!

describe('SMS tool to interactive component scope', () => {
  beforeAll(() => registerSmsModule({ api: new ModuleApiRouter<SmsActor>(), tools: new ToolRegistry<SmsActor>(), ui }))
  beforeEach(() => vi.clearAllMocks())

  it.each([
    ['sms.students.search', { query: '陈', classId: 8, studentId: 42, limit: 10, cursor: 5 }, searchStudents, 'sms.student-table'],
    ['sms.teachers.list', { query: '陈', teacherId: 2, userId: 9, limit: 10 }, listTeachers, 'sms.teacher-table'],
    ['sms.classes.list', { query: '8I', classId: 8, gradeId: 3, academicYearId: 1, limit: 10 }, listClasses, 'sms.class-table']
  ] as const)('executes and renders the same exact filters for %s', async (id, input, service, component) => {
    const definition = capability(id)
    await definition.execute(input, actor)
    expect(service).toHaveBeenCalledWith(actor, input)
    expect(buildResultComponentDirective(definition, { ...input, rows: [{ name: 'fake' }], organizationId: 99 }, ui))
      .toMatchObject({ component, props: input })
  })

  it('keeps student detail cards scoped to exactly the requested student', () => {
    expect(buildResultComponentDirective(capability('sms.students.get'), { studentId: 42 }, ui))
      .toMatchObject({ component: 'sms.student-table', props: { studentId: 42 } })
  })

  it('repairs an old empty roster card to its executed class and date', () => {
    const preferred = { component: 'sms.attendance-roster', props: {} }
    const calls = [{ id: 'roster-8i', name: 'sms.attendance.roster', status: 'success', arguments: { classId: 8, date: '2026-11-25', session: 'morning' } }]
    expect(resolveToolResultComponent(calls, capability, ui, preferred)).toMatchObject({
      component: preferred.component, sourceToolCallId: 'roster-8i', props: calls[0]!.arguments
    })
    expect(preferred.props).toEqual({})
  })

  it.each([{ rows: [] }, { rows: [{ studentId: 42, studentName: '测试学生', studentNo: 'S42', recordId: null, status: null, remark: null, updatedAt: null }] }])('captures resolved roster defaults and projects only rows, including $rows', async ({ rows }) => {
    const result = { classId: 8, className: '8I', date: '2026-11-25', session: 'morning' as const, rows }
    vi.mocked(listAttendanceRoster).mockResolvedValue(result)
    const definition = capability('sms.attendance.roster')
    const payload = await definition.execute({}, actor)
    expect(buildResultComponentDirective(definition, {}, ui, payload)?.props)
      .toEqual({ classId: 8, date: '2026-11-25', session: 'morning' })
    const table = buildCapabilityResultTable(definition, payload)!
    expect(table.total).toBe(rows.length)
    expect(table.rows).toEqual(rows.map(row => ({ studentName: row.studentName, studentNo: row.studentNo, status: null, remark: null })))
  })

  it.each([
    ['sms.leave.list', { status: 'pending', type: 'sick', studentId: 42, limit: 10 }],
    ['sms.scores.sheet', { examId: 3 }],
    ['sms.schedules.search', { kind: 'teacher', query: 'Lee', weekday: 3, offset: 60 }],
    ['sms.timetable.list', { classId: 8, termId: 2, teacherUserId: 9, status: 'published', limit: 300 }]
  ])('retains complete filters for %s', (id, input) => {
    expect(buildResultComponentDirective(capability(id as string), input, ui)?.props).toEqual(input)
  })

  it.each([
    ['sms.student-table', { classId: -1 }],
    ['sms.student-table', { studentId: '42' }],
    ['sms.student-table', { cursor: 0 }],
    ['sms.teacher-table', { teacherId: 1.5 }],
    ['sms.teacher-table', { userId: 0 }],
    ['sms.class-table', { gradeId: 0 }],
    ['sms.class-table', { academicYearId: '1' }],
    ['sms.class-table', { rows: [] }],
    ['sms.attendance-roster', { studentId: 42 }],
    ['sms.leave-table', { type: 'fabricated' }],
    ['sms.timetable-grid', { teacherUserId: -1 }],
    ['sms.timetable-grid', { limit: 401 }],
    ['sms.grade-entry-sheet', {}]
  ])('rejects unsupported or invalid props for %s: %j', (id, props) => {
    expect(() => ui.validateProps(id as string, props)).toThrow()
  })
})
