export const calendarKinds = { 'calendar': '学校日程', 'teaching-days': '每月教学日数' }
const weekly = {
  class: '班级课表', teacher: '教师课表', student: '学生班级课表', room: '教室课表', subject: '小学科目课表'
}
const resources = {
  allocation: '走班分配', duty: '小学教学分工', staff: '教职工座位', archive: '历次原表检索'
}
export const timetableGroups = { 课程表: weekly, 教学资料: resources }
export const timetableKinds = { ...weekly, ...resources }
export type ScheduleKind = keyof typeof calendarKinds | keyof typeof timetableKinds
