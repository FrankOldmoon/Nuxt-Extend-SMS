import { sql, type SQL } from 'drizzle-orm'
import { db } from '../../../server/sdk'
import { smsClasses, smsTeachers, smsStudents, smsStudentAwards } from './database/schema'
import { buildDataScopeWhere, type toDataScopeActor } from '../../../server/utils/dashboard/crudService'
import { getExposedTableMeta } from '../../../server/utils/dashboard/tables'

export const profileTables = { classes: smsClasses, teachers: smsTeachers, students: smsStudents, studentAwards: smsStudentAwards }
export type ProfileKind = keyof typeof profileTables
type Actor = NonNullable<ReturnType<typeof toDataScopeActor>>

export async function visibleProfiles(kind: ProfileKind, actor: Actor) {
  const table = profileTables[kind]
  const scope = await buildDataScopeWhere(getExposedTableMeta(kind)!, table, actor)
  return sql`select * from ${table}
    where ${table.organizationId} = ${actor.organizationId}
      and ${table.tenantId} is not distinct from ${actor.tenantId}::integer
      and ${table.deletedAt} is null and ${scope ?? sql`true`}`
}

function teachingLinks(includeTimetable: boolean) {
  // The directory and class roster share an import digest. A display name alone never creates a link.
  // Resolve duplicates against the entire class's directory, before restricting visible teachers.
  const schedule = includeTimetable
    ? sql`union
    select c.id, t.id, 'teaching', trim(split_part(r.detail, ' G', 1)), y.name
    from current_classes c join sms_academic_years y on y.id=c.academic_year_id and y.organization_id=c.organization_id and y.deleted_at is null
    join sms_schedule_records r on r.organization_id=c.organization_id and r.kind='teacher'
      and r.division='SD' and r.school_year_end=y.end_date and r.edition_date between y.start_date and y.end_date
    join (select organization_id,school_year_end,max(edition_date) as edition_date
          from sms_schedule_records where kind='teacher' and division='SD'
          group by organization_id,school_year_end) latest
      on latest.organization_id=r.organization_id and latest.school_year_end=r.school_year_end and latest.edition_date=r.edition_date
    join current_teachers t on t.user_id=r.teacher_user_id
    where upper(c.name) ~ '^[0-9]{1,2}[A-Z]$'
      and ('G'||upper(c.name)) = any(regexp_split_to_array(upper(r.detail),'[^A-Z0-9]+'))
      and r.detail ~ ' G[0-9]'`
    : sql``
  return sql`select c.id as class_id,t.id as teacher_id,'homeroom' as role,'' as subject,y.name as year
    from current_classes c join current_teachers t on t.user_id=c.homeroom_user_id or (
      t.class_label=c.name and c.source_data->>'importDigest'=t.source_data->>'importDigest'
      and lower(trim(concat_ws(' ',t.prefix,t.english_name))) = any(regexp_split_to_array(lower(trim(c.class_teacher_names)), '[[:space:]]*,[[:space:]]*'))
      and not exists(select 1 from sms_teachers dup where dup.id<>t.id and dup.organization_id=t.organization_id
        and dup.tenant_id is not distinct from t.tenant_id and dup.deleted_at is null and dup.class_label=t.class_label
        and lower(trim(concat_ws(' ',dup.prefix,dup.english_name)))=lower(trim(concat_ws(' ',t.prefix,t.english_name)))))
    left join sms_academic_years y on y.id=c.academic_year_id and y.organization_id=c.organization_id and y.deleted_at is null
    union select c.id,t.id, case when a.role='homeroom' then 'homeroom' else 'teaching' end,coalesce(s.name,''), y.name
    from sms_teacher_assignments a join current_classes c on c.id=a.class_id and c.organization_id=a.organization_id
      and c.tenant_id is not distinct from a.tenant_id
    join current_teachers t on t.user_id=a.teacher_user_id and (a.teacher_id is null or t.id=a.teacher_id)
    left join sms_subjects s on s.id=a.subject_id and s.organization_id=a.organization_id and s.deleted_at is null
    left join sms_academic_years y on y.id=a.academic_year_id and y.organization_id=a.organization_id and y.deleted_at is null
    where a.deleted_at is null and (a.academic_year_id is null or a.academic_year_id=c.academic_year_id)
    ${schedule}`
}

export async function linkedRows(source: ProfileKind, target: ProfileKind, id: number, actor: Actor, page: number, timetable: boolean) {
  const visible = await visibleProfiles(target, actor)
  let query: SQL
  if ((source === 'classes' && target === 'teachers') || (source === 'teachers' && target === 'classes')) {
    const fromClass = source === 'classes'
    const origin = await visibleProfiles(source, actor)
    query = sql`with current_classes as (${fromClass ? sql`select * from (${origin}) root where id=${id}` : visible}),
      current_teachers as (${fromClass ? visible : sql`select * from (${origin}) root where id=${id}`}),
      links as (${teachingLinks(timetable)})
      select distinct p.id, ${fromClass ? sql`coalesce(p.english_name,p.name,p.employee_no)` : sql`p.name`} as label,
      l.role,l.subject,l.year from links l join ${fromClass ? sql`current_teachers p on p.id=l.teacher_id` : sql`current_classes p on p.id=l.class_id`}`
  } else if (source === 'classes' && target === 'students') {
    query = sql`select id,name as label,student_no as subject from (${visible}) p where class_id=${id}`
  } else {
    const origin = await visibleProfiles(source, actor)
    if (source === 'students' && target === 'classes') {
      query = sql`select p.id,p.name as label from (${visible}) p join (${origin}) o on o.class_id=p.id where o.id=${id}`
    } else if (source === 'students' && target === 'studentAwards') {
      query = sql`select p.id,p.competition as label,p.award as subject from (${visible}) p join (${origin}) o on o.student_no=p.card_number where o.id=${id}`
    } else throw createError({ statusCode: 400 })
  }
  const result = await db.execute<{ id: number, label: string, role?: string, subject?: string, year?: string }>(
    sql`select * from (${query}) links order by ${target === 'teachers' || source === 'teachers' ? sql`role,label,id,subject,year` : sql`label,id`} limit 21 offset ${(page - 1) * 20}`)
  return { rows: result.rows.slice(0, 20), more: result.rows.length > 20 }
}
