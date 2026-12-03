import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { authorizeFileRequest } from '~~/server/utils/fileRequest'
import { getAbsolutePath } from '~~/server/utils/fileStorage'
import { requireDashboardAccess } from '~~/server/utils/auth'

const run = promisify(execFile)
let active = 0

export default defineEventHandler(async (event) => {
  const { table, path, mode } = await readBody(event) ?? {}
  if (!['studentAwards', 'schoolTrophies'].includes(table) || typeof path !== 'string' || !['create', 'update'].includes(mode)) {
    throw createError({ statusCode: 400, message: 'Invalid recognition request' })
  }
  await requireDashboardAccess(event, table, mode)
  const user = await requireUser(event)
  await enforceRateLimit(event, { keyPrefix: 'award-ocr', max: 20, windowMs: 60000, identifier: String(user.user.id) })
  const file = await authorizeFileRequest(event, path)
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimeType ?? '')) {
    throw createError({ statusCode: 415, message: 'Upload a JPEG, PNG or WebP image for recognition' })
  }
  if (active >= 3) throw createError({ statusCode: 429, message: 'Recognition busy' })
  active++
  try {
    const { stdout } = await run('python3', [resolve('scripts/sms/award_ocr.py'), getAbsolutePath(file.path), table], {
      timeout: 55000, maxBuffer: 32768, env: { ...process.env, OMP_THREAD_LIMIT: '1' }
    })
    return { fields: JSON.parse(stdout) as Record<string, string> }
  } catch {
    throw createError({ statusCode: 422, message: 'Image could not be read' })
  } finally {
    active--
  }
})
