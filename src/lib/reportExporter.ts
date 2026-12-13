import {jsPDF} from 'jspdf';

export interface ExportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface ExportTablePayload {
  title: string;
  subtitle: string;
  fileNameBase: string;
  businessName: string;
  gstin?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string | number>>;
  footerSummary?: Array<{label: string; value: string}>;
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) before writing CSV or XLSX cells.
 */
function neutralizeSpreadsheetCell(value: string | number | undefined | null): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 1. CSV Export (UTF-8 BOM so Excel displays ₹ and Devanagari text properly)
 */
export function exportReportCsv(payload: ExportTablePayload): void {
  const escapeCsv = (raw: string | number | undefined | null): string => {
    const safe = neutralizeSpreadsheetCell(raw);
    if (/[",\r\n]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const lines: string[] = [];
  lines.push(payload.columns.map((c) => escapeCsv(c.label)).join(','));

  for (const row of payload.rows) {
    lines.push(payload.columns.map((c) => escapeCsv(row[c.key])).join(','));
  }

  if (payload.footerSummary && payload.footerSummary.length > 0) {
    lines.push('');
    for (const item of payload.footerSummary) {
      lines.push(`${escapeCsv(item.label)},${escapeCsv(item.value)}`);
    }
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {type: 'text/csv;charset=utf-8;'});
  triggerBlobDownload(blob, `${payload.fileNameBase}.csv`);
}

/**
 * Minimal zero-dependency CRC32 + Store-mode ZIP builder for standards-compliant OpenXML .xlsx workbooks.
 */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoreZip(entries: Array<{name: string; content: string}>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    result.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    result.set(p, pos);
    pos += p.length;
  }
  result.set(eocd, pos);
  return result;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx: number): string {
  let s = '';
  let n = colIdx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * 2. Native Excel .xlsx Export (OpenXML SpreadsheetML inside ZIP — zero third-party CVEs)
 */
export function exportReportXlsx(payload: ExportTablePayload): void {
  const xmlRows: string[] = [];
  let rowNum = 1;

  const pushRow = (values: Array<string | number>) => {
    const cells = values
      .map((val, cIdx) => {
        const ref = `${colLetter(cIdx)}${rowNum}`;
        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<c r="${ref}"><v>${val}</v></c>`;
        }
        const safeStr = escapeXml(neutralizeSpreadsheetCell(val));
        return `<c r="${ref}" t="inlineStr"><is><t>${safeStr}</t></is></c>`;
      })
      .join('');
    xmlRows.push(`<row r="${rowNum}">${cells}</row>`);
    rowNum += 1;
  };

  pushRow([`${payload.businessName}${payload.gstin ? ` (GSTIN: ${payload.gstin})` : ''}`]);
  pushRow([payload.title, payload.subtitle]);
  pushRow([]);
  pushRow(payload.columns.map((c) => c.label));

  for (const row of payload.rows) {
    pushRow(
      payload.columns.map((c) => {
        const val = row[c.key];
        return typeof val === 'number' ? val : String(val ?? '');
      }),
    );
  }

  if (payload.footerSummary && payload.footerSummary.length > 0) {
    pushRow([]);
    for (const item of payload.footerSummary) {
      pushRow([item.label, item.value]);
    }
  }

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${xmlRows.join('')}</sheetData>` +
    '</worksheet>';

  const safeSheetName = payload.title.replace(/[\\/*?:[\]]/g, '').slice(0, 28) || 'Report';

  const zipBytes = buildStoreZip([
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/workbook" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
        '</workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: sheetXml,
    },
  ]);

  const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `${payload.fileNameBase}.xlsx`);
}

/**
 * 3. Offline PDF Export via jsPDF (A4 Landscape for wide financial / GST tables)
 */
export function exportReportPdf(payload: ExportTablePayload): void {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const usableWidth = pageWidth - margin * 2;

  const sanitizePdf = (val: string | number | undefined | null): string =>
    String(val ?? '')
      .replace(/₹/g, 'Rs. ')
      .replace(/[^\x20-\x7E]/g, ' ');

  let y = 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdf(payload.businessName), margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const metaRight = payload.gstin
    ? `GSTIN: ${sanitizePdf(payload.gstin)}  |  Generated: ${new Date().toLocaleDateString('en-IN')}`
    : `Generated: ${new Date().toLocaleDateString('en-IN')}`;
  doc.text(metaRight, pageWidth - margin, y, {align: 'right'});

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(37, 99, 235);
  doc.text(sanitizePdf(payload.title), margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(sanitizePdf(payload.subtitle), pageWidth - margin, y, {align: 'right'});

  y += 4;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  const colCount = Math.max(1, payload.columns.length);
  const colWidth = usableWidth / colCount;

  const drawTableHeader = () => {
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y - 3.5, usableWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    payload.columns.forEach((col, i) => {
      const x = col.align === 'right' ? margin + (i + 1) * colWidth - 1.5 : margin + i * colWidth + 1.5;
      doc.text(sanitizePdf(col.label).slice(0, 28), x, y, {
        align: col.align === 'right' ? 'right' : 'left',
      });
    });
    y += 5.5;
  };

  drawTableHeader();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);

  for (const row of payload.rows) {
    if (y > pageHeight - 20) {
      doc.addPage();
      y = 16;
      drawTableHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
    }

    payload.columns.forEach((col, i) => {
      const x = col.align === 'right' ? margin + (i + 1) * colWidth - 1.5 : margin + i * colWidth + 1.5;
      const text = sanitizePdf(row[col.key]).slice(0, 32);
      doc.text(text, x, y, {align: col.align === 'right' ? 'right' : 'left'});
    });
    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y + 1.8, pageWidth - margin, y + 1.8);
    y += 5.5;
  }

  if (payload.footerSummary && payload.footerSummary.length > 0) {
    if (y > pageHeight - 24) {
      doc.addPage();
      y = 18;
    }
    y += 3;
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y - 3, usableWidth, payload.footerSummary.length * 5.2 + 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    for (const item of payload.footerSummary) {
      doc.text(sanitizePdf(item.label), margin + 2, y + 1);
      doc.text(sanitizePdf(item.value), pageWidth - margin - 2, y + 1, {align: 'right'});
      y += 5.2;
    }
  }

  doc.save(`${payload.fileNameBase}.pdf`);
}
