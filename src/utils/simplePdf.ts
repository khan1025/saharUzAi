/**
 * Zero-dependency PDF 1.4 tabular report generator (works on both Node.js & Browser).
 * Generates valid multi-page A4 PDF documents with Courier/Helvetica metrics and accurate byte-offset xref tables.
 */

export interface PdfColumn {
  header: string;
  width: number; // character width in monospace layout
  align?: 'left' | 'right';
}

const CYRILLIC_TO_LATIN: Record<string, string> = {
  А: 'A', а: 'a', Б: 'B', б: 'b', В: 'V', в: 'v', Г: 'G', г: 'g',
  Д: 'D', д: 'd', Е: 'E', е: 'e', Ё: 'Yo', ё: 'yo', Ж: 'J', ж: 'j',
  З: 'Z', з: 'z', И: 'I', и: 'i', Й: 'Y', й: 'y', К: 'K', к: 'k',
  Л: 'L', л: 'l', М: 'M', м: 'm', Н: 'N', н: 'n', О: 'O', о: 'o',
  П: 'P', п: 'p', Р: 'R', р: 'r', С: 'S', с: 's', Т: 'T', т: 't',
  У: 'U', у: 'u', Ф: 'F', ф: 'f', Х: 'X', х: 'x', Ц: 'Ts', ц: 'ts',
  Ч: 'Ch', ч: 'ch', Ш: 'Sh', ш: 'sh', Щ: 'Shch', щ: 'shch',
  Ъ: "'", ъ: "'", Ы: 'I', ы: 'i', Ь: '', ь: '', Э: 'E', э: 'e',
  Ю: 'Yu', ю: 'yu', Я: 'Ya', я: 'ya',
  Ў: "O'", ў: "o'", Қ: 'Q', қ: 'q', Ғ: "G'", ғ: "g'", Ҳ: 'H', ҳ: 'h',
};

export function toPdfAscii(input: unknown): string {
  const raw = String(input ?? '');
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (CYRILLIC_TO_LATIN[ch] !== undefined) {
      out += CYRILLIC_TO_LATIN[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if (ch === '‘' || ch === '’' || ch === 'ʻ' || ch === 'ʼ' || ch === '`') {
      out += "'";
    } else if (ch === '“' || ch === '”') {
      out += '"';
    } else if (ch === '—' || ch === '–' || ch === '−') {
      out += '-';
    } else if (ch === '№') {
      out += 'No.';
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else {
      out += ' ';
    }
  }
  return out;
}

function escapePdfLiteral(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function padCell(text: unknown, width: number, align: 'left' | 'right' = 'left'): string {
  const clean = toPdfAscii(text).replace(/\s+/g, ' ').trim();
  const clipped = clean.length > width ? (width > 2 ? clean.slice(0, width - 2) + '..' : clean.slice(0, width)) : clean;
  if (align === 'right') {
    return clipped.padStart(width, ' ');
  }
  return clipped.padEnd(width, ' ');
}

export function buildTabularPdfBytes(params: {
  title: string;
  subtitle?: string;
  summaryLines?: string[];
  columns: PdfColumn[];
  rows: Array<Array<string | number>>;
}): Uint8Array {
  const { title, subtitle, summaryLines = [], columns, rows } = params;

  const headerLine = columns.map((c) => padCell(c.header, c.width, c.align)).join(' ');
  const sepLine = columns.map((c) => '-'.repeat(c.width)).join(' ');

  const allBodyLines: string[] = [];
  if (summaryLines.length > 0) {
    for (const line of summaryLines) {
      allBodyLines.push(toPdfAscii(line));
    }
    allBodyLines.push('');
  }
  allBodyLines.push(headerLine);
  allBodyLines.push(sepLine);
  for (const row of rows) {
    const formatted = columns.map((col, idx) => padCell(row[idx] ?? '', col.width, col.align)).join(' ');
    allBodyLines.push(formatted);
  }

  // A4 Landscape if total row length > 95 chars, otherwise A4 Portrait
  const maxLineLen = Math.max(headerLine.length, ...allBodyLines.map((l) => l.length), 60);
  const isLandscape = maxLineLen > 90;
  const pageWidth = isLandscape ? 842 : 595;
  const pageHeight = isLandscape ? 595 : 842;
  const marginX = 28;
  const topY = pageHeight - 34;
  const fontSize = isLandscape ? 8 : 8.5;
  const leading = 11.5;
  const maxLinesPerPage = Math.floor((topY - 72) / leading);

  const pagesLines: string[][] = [];
  for (let i = 0; i < Math.max(1, allBodyLines.length); i += maxLinesPerPage) {
    pagesLines.push(allBodyLines.slice(i, i + maxLinesPerPage));
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: Font Courier, 4: Font Courier-Bold
  // For each page k: content object (5 + 2k), page object (6 + 2k)
  const objects: Array<{ id: number; body: string }> = [];
  const pageIds: number[] = [];

  for (let pIdx = 0; pIdx < pagesLines.length; pIdx++) {
    const contentId = 5 + pIdx * 2;
    const pageId = 6 + pIdx * 2;
    pageIds.push(pageId);

    const streamOps: string[] = [];
    streamOps.push('BT');
    streamOps.push(`/F2 12 Tf`);
    streamOps.push(`1 0 0 1 ${marginX} ${topY} Tm`);
    streamOps.push(`(${escapePdfLiteral(toPdfAscii(title))}) Tj`);

    let curY = topY - 16;
    if (subtitle) {
      streamOps.push(`/F1 8.5 Tf`);
      streamOps.push(`1 0 0 1 ${marginX} ${curY} Tm`);
      streamOps.push(
        `(${escapePdfLiteral(toPdfAscii(`${subtitle} | Sahifa ${pIdx + 1}/${pagesLines.length}`))}) Tj`
      );
      curY -= 14;
    }

    streamOps.push(`/F1 ${fontSize} Tf`);
    for (const line of pagesLines[pIdx]) {
      streamOps.push(`1 0 0 1 ${marginX} ${curY.toFixed(1)} Tm`);
      streamOps.push(`(${escapePdfLiteral(line)}) Tj`);
      curY -= leading;
    }
    streamOps.push('ET');
    const streamStr = streamOps.join('\n');

    objects.push({
      id: contentId,
      body: `<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`,
    });
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
  }

  const fixedObjects: Array<{ id: number; body: string }> = [
    { id: 1, body: `<< /Type /Catalog /Pages 2 0 R >>` },
    { id: 2, body: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>` },
    { id: 3, body: `<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>` },
    { id: 4, body: `<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>` },
    ...objects,
  ].sort((a, b) => a.id - b.id);

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    offset += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const xrefOffsets: number[] = [0];
  for (const obj of fixedObjects) {
    xrefOffsets[obj.id] = offset;
    pushStr(`${obj.id} 0 obj\n${obj.body}\nendobj\n`);
  }

  const xrefStart = offset;
  pushStr(`xref\n0 ${fixedObjects.length + 1}\n`);
  pushStr(`0000000000 65535 f \n`);
  for (let id = 1; id <= fixedObjects.length; id++) {
    const offStr = String(xrefOffsets[id] ?? 0).padStart(10, '0');
    pushStr(`${offStr} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${fixedObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const result = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    result.set(c, pos);
    pos += c.length;
  }
  return result;
}

export function triggerPdfDownload(filename: string, pdfBytes: Uint8Array): void {
  if (typeof window === 'undefined') return;
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
