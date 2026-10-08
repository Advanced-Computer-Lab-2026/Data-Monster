// Tiny dependency-free PDF writer (A4, Helvetica / Helvetica-Bold, text + lines).
// Enough for the transcript export, so no extra npm package is required.
const PAGE_W = 595;
const PAGE_H = 842;

const clean = (value) => String(value ?? '')
  .replace(/[^\x20-\x7E]/g, '?')            // keep to basic Latin so the built-in fonts work
  .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

class SimplePdf {
  constructor() {
    this.pages = [];
    this.addPage();
  }

  addPage() {
    this.pages.push([]);
    return this.pages.length - 1;
  }

  get pageCount() { return this.pages.length; }

  // y is measured from the TOP of the page to make layout code easier.
  text(x, y, value, { size = 10, bold = false, page = this.pages.length - 1 } = {}) {
    this.pages[page].push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${(PAGE_H - y).toFixed(2)} Td (${clean(value)}) Tj ET`);
  }

  line(x1, y1, x2, y2, { width = 0.5, page = this.pages.length - 1 } = {}) {
    this.pages[page].push(`${width} w ${x1.toFixed(2)} ${(PAGE_H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_H - y2).toFixed(2)} l S`);
  }

  toBuffer() {
    const objects = [];
    const add = (body) => { objects.push(body); return objects.length; };

    const catalogId = add('<< /Type /Catalog /Pages 2 0 R >>');
    add(''); // pages object, filled in below
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    const pageIds = this.pages.map((commands) => {
      const stream = commands.join('\n');
      const contentId = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
      return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentId} 0 R >>`);
    });
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    let output = '%PDF-1.4\n';
    const offsets = [];
    objects.forEach((body, index) => {
      offsets.push(Buffer.byteLength(output, 'latin1'));
      output += `${index + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefStart = Buffer.byteLength(output, 'latin1');
    output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((offset) => { output += `${String(offset).padStart(10, '0')} 00000 n \n`; });
    output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    return Buffer.from(output, 'latin1');
  }
}

module.exports = { SimplePdf, PAGE_W, PAGE_H };