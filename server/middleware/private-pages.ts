/** School pages contain user-specific records and must never use shared caches. */
export default defineEventHandler((event) => {
  const path = getRequestURL(event).pathname
  if (/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?sms(?:\/|$)/.test(path)
    || path.startsWith('/api/modules/sms/')
    || path.startsWith('/api/agent/')) {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
  }
})
