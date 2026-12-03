import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import studentTemplate from '../assets/awards/studentAwards.xlsx?url'
import trophyTemplate from '../assets/awards/schoolTrophies.xlsx?url'
import type { awardSheets } from '../../shared/awardSheets'

type Sheet = (typeof awardSheets)[number]
type AwardRow = Record<string, string | number | null>

const sheetPath = 'xl/worksheets/sheet1.xml'
const relationshipNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships'
const documentRelationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

// Keep literal spreadsheet values (including leading zeroes and formula-like text).
function xmlText(value: string) {
  return value.replace(/_x[0-9a-f]{4}_/gi, token => '_x005F_' + token.slice(1))
    // XML 1.0 reserves these controls; Excel uses escaped text for them.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ch => '_x' + ch.charCodeAt(0).toString(16).padStart(4, '0') + '_')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export async function downloadAwardSheet(sheet: Sheet, records: AwardRow[], attachmentLabel: string) {
  const students = sheet.table === 'studentAwards'
  const response = await fetch(students ? studentTemplate : trophyTemplate)
  if (!response.ok) throw new Error('Excel template unavailable')
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()))
  const template = strFromU8(files[sheetPath]!)
  const dataStart = template.indexOf('</row>') + '</row>'.length
  const dataEnd = template.indexOf('</sheetData>')
  const rowXml: string[] = []
  const hyperlinks: string[] = []
  const relationships: string[] = []

  // The student template has 32 pre-numbered lines, beginning at 169.
  const lineCount = students ? Math.max(32, records.length) : records.length
  for (let index = 0; index < lineCount; index++) {
    const row = index + 2
    const record = records[index]
    const serial = index + (students ? 169 : 1)
    const cells = [`<c r="A${row}"${students ? ' s="6"' : ''}><v>${serial}</v></c>`]
    if (record) {
      for (const [col, { key }] of sheet.columns.entries()) {
        const value = record[key]
        if (!col || value == null || value === '') continue
        const ref = String.fromCharCode(65 + col) + row
        let display = String(value)
        if (key === 'certificate' || key === 'photo') {
          const path = display.startsWith('/api/files/serve/') ? display.slice('/api/files/serve/'.length) : display
          const url = new URL('/api/files/serve/' + path.split('/').map(encodeURIComponent).join('/'), location.origin)
          const id = 'rId' + row
          hyperlinks.push(`<hyperlink ref="${ref}" r:id="${id}"/>`)
          relationships.push(`<Relationship Id="${id}" Type="${documentRelationship}/hyperlink" Target="${xmlText(url.href)}" TargetMode="External"/>`)
          display = attachmentLabel
        }
        cells.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(display)}</t></is></c>`)
      }
    }
    rowXml.push(`<row r="${row}">${cells.join('')}</row>`)
  }
  const lastCol = String.fromCharCode(64 + sheet.columns.length)
  let xml = (template.slice(0, dataStart) + rowXml.join('') + template.slice(dataEnd))
    .replace(/<dimension ref="[^"]+"\/>/, `<dimension ref="A1:${lastCol}${lineCount + 1}"/>`)
  if (hyperlinks.length) {
    xml = xml.replace('</sheetData>', '</sheetData><hyperlinks>' + hyperlinks.join('') + '</hyperlinks>')
    files['xl/worksheets/_rels/sheet1.xml.rels'] = strToU8(`<Relationships xmlns="${relationshipNamespace}">${relationships.join('')}</Relationships>`)
  }
  files[sheetPath] = strToU8(xml)
  const bytes = zipSync(files)
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = sheet.name + '.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
