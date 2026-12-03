// UI copy only. Student names, record values and conversation contents are never translated.
const catalogs = import.meta.glob<Record<string, string>>('../../i18n/*.json', { eager: true, import: 'default' })
const english: Record<string, string> = Object.assign({}, ...Object.values(catalogs))

export function smsTranslate(locale: string, message: string, params: Record<string, unknown> = {}): string {
  const copy = locale === 'zh-CN' ? message : (english[message] ?? message)
  return copy.replace(/\{(\w+)\}/g, (token, key: string) => Object.hasOwn(params, key) ? String(params[key] ?? '') : token)
}
