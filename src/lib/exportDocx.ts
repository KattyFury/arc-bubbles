// Builds the builder list as a Word file (.docx, also opens in Google Docs) and downloads it.
import { type Member } from '@/data/types'
import { safeHref } from './favicon'

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

function crc32(bytes: Uint8Array): number {
  let crc = ~0
  for (const b of bytes) {
    crc ^= b
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return ~crc >>> 0
}

/** Uncompressed zip: a .docx is a zip of XML files. */
function zip(files: Record<string, string>): Blob {
  const enc = new TextEncoder()
  const parts: BlobPart[] = []
  const central: BlobPart[] = []
  let offset = 0
  let centralSize = 0
  for (const [path, content] of Object.entries(files)) {
    const name = enc.encode(path)
    const data = enc.encode(content)
    // Shared by both headers: version, flags, method, time, date (1980-01-01), crc, sizes, name length, extra length.
    const meta = new DataView(new ArrayBuffer(26))
    meta.setUint16(0, 20, true)
    meta.setUint16(2, 0x0800, true)
    meta.setUint16(8, 0x21, true)
    meta.setUint32(10, crc32(data), true)
    meta.setUint32(14, data.length, true)
    meta.setUint32(18, data.length, true)
    meta.setUint16(22, name.length, true)
    const tail = new DataView(new ArrayBuffer(14))
    tail.setUint32(10, offset, true)
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), meta.buffer, name, data)
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), meta.buffer, tail.buffer, name)
    offset += 30 + name.length + data.length
    centralSize += 46 + name.length
  }
  const count = Object.keys(files).length
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, count, true)
  end.setUint16(10, count, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006'
const MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml'

const run = (text: string, props = '') => `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`

/** Column widths in twentieths of a point; the dapp columns share the rest of a landscape A4 page. */
const PAGE_W = 15398
const FIXED = [
  ['STT', 700],
  ['Tên', 3000],
  ['Sao', 900],
  ['Profile Arc', 1500],
  ['Profile X', 2400],
] as const

/** A sheet-like table: one row per builder, one boxed cell per field. A missing field is a dash. */
export function buildersDocx(builders: Member[], title: string, subtitle: string): Blob {
  const links: string[] = []
  const link = (text: string, url?: string) => {
    const href = url && safeHref(url)
    if (!href) return run('–')
    links.push(href)
    return `<w:hyperlink r:id="link${links.length}">${run(text, '<w:color w:val="1E6DF7"/>')}</w:hyperlink>`
  }
  const dapps = Math.max(3, ...builders.map((m) => m.projects.length))
  const dappW = Math.floor((PAGE_W - FIXED.reduce((sum, [, w]) => sum + w, 0)) / dapps)
  const widths = [...FIXED.map(([, w]) => w), ...Array<number>(dapps).fill(dappW)]
  const row = (cells: string[], props = '', shade = '') =>
    `<w:tr><w:trPr><w:cantSplit/>${props}</w:trPr>${cells
      .map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${shade}<w:vAlign w:val="center"/></w:tcPr><w:p>${c}</w:p></w:tc>`)
      .join('')}</w:tr>`
  const head = [...FIXED.map(([name]) => name), ...Array.from({ length: dapps }, (_, i) => `Dapp ${i + 1}`)]
  const rows = builders.map((m, n) =>
    row([
      run(String(n + 1)),
      run(m.name, '<w:b/>'),
      m.tier > 0 ? run('★'.repeat(m.tier), '<w:color w:val="E0A100"/>') : run('–'),
      link('Arc House', m.arcHouse),
      link(`@${m.x?.split('/').pop() ?? ''}`, m.x),
      ...Array.from({ length: dapps }, (_, i) => {
        const p = m.projects[i]
        return p ? link(p.linkStatus === 'dead' ? `${p.name} (!)` : p.name, p.url) : run('–')
      }),
    ]),
  )
  const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="B7C3D6"/>`)
    .join('')
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
    '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    row(head.map((name) => run(name, '<w:b/>')), '<w:tblHeader/>', '<w:shd w:val="clear" w:color="auto" w:fill="DCEAFF"/>') +
    rows.join('') +
    '</w:tbl><w:p/>'
  const body =
    `<w:p><w:pPr><w:spacing w:after="40"/></w:pPr>${run(title, '<w:b/><w:sz w:val="36"/>')}</w:p>` +
    `<w:p><w:pPr><w:spacing w:after="200"/></w:pPr>${run(subtitle, '<w:color w:val="6B7A90"/><w:sz w:val="20"/>')}</w:p>` +
    table
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${MIME}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${MIME}.styles+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="doc" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `${XML}<w:document ${W} xmlns:r="${REL}"><w:body>${body}<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/styles.xml': `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="19"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/>${links
      .map((href, i) => `<Relationship Id="link${i + 1}" Type="${REL}/hyperlink" Target="${esc(href)}" TargetMode="External"/>`)
      .join('')}</Relationships>`,
  })
}

export function exportDocx(builders: Member[], title: string, subtitle: string): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(buildersDocx(builders, title, subtitle))
  link.download = `avnb-builders-${new Date().toLocaleDateString('en-CA')}.docx`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
