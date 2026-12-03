import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { localizeSmsForm } from '../app/utils/localizeSmsForm'
import { smsTranslate } from '../app/utils/smsLocale'
import type { SmsFormDescriptor } from '../app/composables/useSmsChat'

describe('SMS metadata localization', () => {
  it('translates fixed form copy and enums without changing record labels, field values or the source schema', () => {
    const form: SmsFormDescriptor = {
      submitLabel: '保存修改', fields: [
        { key: 'name', label: '姓名', type: 'text', placeholder: '例如：张三', help: '可选，最多 200 字' },
        { key: 'studentId', label: '学生', type: 'select', options: [{ label: '姓名', value: 42 }] },
        { key: 'customRelation', label: '名称', type: 'select', options: [{ label: '状态', value: 'custom' }] },
        { key: 'status', label: '状态', type: 'select', options: [{ label: '已通过', value: 'approved' }] }
      ]
    }
    const before = structuredClone(form)
    const translated = localizeSmsForm(form, message => smsTranslate('en', message))
    expect(translated.submitLabel).toBe('Save changes')
    expect(translated.fields[0]).toMatchObject({ key: 'name', label: 'Name', placeholder: 'For example: Zhang San', help: 'Optional, up to 200 characters' })
    expect(translated.fields[1]!.options).toEqual([{ label: '姓名', value: 42 }])
    expect(translated.fields[2]!.options).toEqual([{ label: '状态', value: 'custom' }])
    expect(translated.fields[3]!.options).toEqual([{ label: 'Approved', value: 'approved' }])
    expect(form).toEqual(before)
    expect(localizeSmsForm(form, message => smsTranslate('zh-CN', message)).submitLabel).toBe('保存修改')
  })

  it.each(['server/capabilities.ts', 'register.ts'])('covers every static user-visible label in %s', (relative) => {
    const file = resolve('modules/sms', relative)
    const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const missing = new Set<string>()
    function visit(node: ts.Node) {
      if (ts.isPropertyAssignment(node)
        && /^(label|title|placeholder|help|submitLabel|cancelLabel)$/.test(node.name.getText(ast))
        && ts.isStringLiteralLike(node.initializer)) {
        const message = node.initializer.text
        if (/[\u4e00-\u9fff]/.test(smsTranslate('en', message))) missing.add(message)
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)
    expect([...missing]).toEqual([])
  })
})
