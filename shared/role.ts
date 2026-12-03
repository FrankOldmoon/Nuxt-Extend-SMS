export function hasSmsRole(name: string | null | undefined, role: 'student' | 'guardian' | 'teacher'): boolean {
  return name === role || name === `sms.${role}`
}
