export type PdfLine =
  | { t: string; size?: number; bold?: boolean; grey?: boolean; gap?: number }
  | { k: string; v: string }
  | { rule: true }
  | { band: string }

const W = 612
const H = 792
const M = 56

const ascii = (s: string) =>
  s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/·/g, '-')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[\\()]/g, (m) => `\\${m}`)

const text = (x: number, y: number, s: string, size: number, bold: boolean, grey: boolean) =>
  `${grey ? '0.42 0.42 0.4 rg' : '0.08 0.08 0.07 rg'} BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${ascii(s)}) Tj ET`

function draw(lines: PdfLine[], page: number, pages: number, footer: string): string {
  const out: string[] = []
  let y = H - M
  for (const l of lines) {
    if ('rule' in l) {
      y -= 8
      out.push(`0.85 0.85 0.83 RG 0.75 w ${M} ${y} m ${W - M} ${y} l S`)
      y -= 12
    } else if ('band' in l) {
      y -= 26
      out.push(`0.93 0.95 0.99 rg ${M} ${y - 6} ${W - 2 * M} 24 re f`)
      out.push(text(M + 10, y + 2, l.band, 11, true, false))
      y -= 14
    } else if ('k' in l) {
      y -= 16
      out.push(text(M, y, l.k, 9.5, false, true))
      out.push(text(M + 170, y, l.v, 10.5, false, false))
      y -= 4
    } else {
      const size = l.size ?? 10.5
      y -= size + (l.gap ?? 5)
      out.push(text(M, y, l.t, size, !!l.bold, !!l.grey))
    }
  }
  out.push(text(M, 36, footer, 8, false, true))
  out.push(text(W - M - 60, 36, `Page ${page} of ${pages}`, 8, false, true))
  return out.join('\n')
}

export const toBase64 = (s: string) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i)
    const b = i + 1 < s.length ? s.charCodeAt(i + 1) : NaN
    const c = i + 2 < s.length ? s.charCodeAt(i + 2) : NaN
    const n = (a << 16) | ((b || 0) << 8) | (c || 0)
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + (Number.isNaN(b) ? '=' : chars[(n >> 6) & 63]) + (Number.isNaN(c) ? '=' : chars[n & 63])
  }
  return out
}

export const bytesToBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return toBase64(s)
}

export function makePdf(pages: PdfLine[][], footer: string): string {
  const objs: string[] = []
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')
  objs.push('<< /Type /Catalog /Pages 2 0 R >>')
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`)
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  pages.forEach((lines, i) => {
    const body = draw(lines, i + 1, pages.length, footer)
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`)
    objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`)
  })
  let pdf = '%PDF-1.4\n'
  const at: number[] = []
  objs.forEach((o, i) => {
    at.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const n of at) pdf += `${String(n).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return toBase64(pdf)
}
