import { describe, expect, it } from 'vitest'
import { smsTranslate } from '../app/utils/smsLocale'

// Discover every catalog, including metadata catalogs added by the module.
const catalogs = import.meta.glob<Record<string, string>>('../i18n/*.json', { eager: true, import: 'default' })
const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()

describe('SMS locale catalogs', () => {
  it('uses consistent translations for shared messages across catalogs', () => {
    const seen = new Map<string, string>()
    for (const catalog of Object.values(catalogs)) {
      for (const [message, translation] of Object.entries(catalog)) {
        if (seen.has(message)) expect(translation, message).toBe(seen.get(message))
        seen.set(message, translation)
      }
    }
  })
  it('loads every catalog as a nonempty flat map of English UI messages', () => {
    expect(Object.keys(catalogs).length).toBeGreaterThan(0)
    for (const [file, catalog] of Object.entries(catalogs)) {
      expect(Object.keys(catalog), file).not.toHaveLength(0)
      for (const [source, translated] of Object.entries(catalog)) {
        expect(typeof translated, `${file}: ${source}`).toBe('string')
        expect(translated.trim(), `${file}: ${source}`).not.toBe('')
        expect(translated, `${file}: ${source}`).not.toMatch(/[\u3400-\u9fff]/u)
      }
    }
  })

  it('preserves every named interpolation token and repeated occurrence', () => {
    for (const [file, catalog] of Object.entries(catalogs)) {
      for (const [source, translated] of Object.entries(catalog)) {
        expect(placeholders(translated), `${file}: ${source}`).toEqual(placeholders(source))
      }
    }
  })

  it('uses English by default and for unsupported locales while retaining Chinese source copy', () => {
    expect(smsTranslate('en', '请先选择学生')).toBe('Select a student first')
    expect(smsTranslate('fr', '请先选择学生')).toBe('Select a student first')
    expect(smsTranslate('zh-CN', '请先选择学生')).toBe('请先选择学生')
  })

  it('interpolates UI copy without translating a supplied student name or record value', () => {
    const params = { p0: '学生甲 {p1}', p1: 7 }
    expect(smsTranslate('en', '{p0}（第 {p1} 列）', params)).toBe('学生甲 {p1} (column 7)')
    expect(smsTranslate('zh-CN', '{p0}（第 {p1} 列）', params)).toBe('学生甲 {p1}（第 7 列）')
    expect(smsTranslate('en', '用户录入的原始内容')).toBe('用户录入的原始内容')
  })
})
