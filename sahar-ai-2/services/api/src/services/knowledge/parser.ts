import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { AppError } from '../../lib/errors.js';

export const MAX_EXTRACTED_CHARS = 500_000;
export const MAX_ZIP_ENTRIES = 256;
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_ZIP_ENTRY_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ZIP_COMPRESSION_RATIO = 50;
export const PARSE_TIMEOUT_MS = 10_000;

export const KNOWLEDGE_ALLOWED_MIMES = new Set<string>([
  'text/plain',
  'text/markdown',
  'application/json',
  'text/csv',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export interface ParsedSegment {
  text: string;
  headingPath: string | null;
  pageNumber: number | null;
  sheetRange: string | null;
}

export interface ParsedDocumentResult {
  normalizedText: string;
  contentSha256: string;
  segments: ParsedSegment[];
  parserName: string;
  warnings: string[];
}

export type PdfTextExtractor = (buffer: Buffer) => Promise<ParsedSegment[]>;

/** Normalize line endings, drop control chars (keeping \n and \t), trim excessive blank lines. */
export function normalizeKnowledgeText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function computeContentSha256(normalizedText: string): string {
  return crypto.createHash('sha256').update(normalizedText, 'utf8').digest('hex');
}

function rejectDangerousXml(xml: string): void {
  if (/<!DOCTYPE\b/i.test(xml) || /<!ENTITY\b/i.test(xml)) {
    throw new AppError(422, 'PARSE_FAILED', 'XML document contains disallowed DTD/ENTITY declarations.');
  }
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

/**
 * Pure-Node bounded ZIP reader (central directory scan) preventing zip-bombs and path traversal.
 * Supports STORED (method 0) and DEFLATE (method 8).
 */
function readZipEntriesBounded(buffer: Buffer, wantedPaths: RegExp[]): Map<string, string> {
  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the tail
  const minEocdSize = 22;
  const maxCommentLen = 65_535;
  const searchStart = Math.max(0, buffer.length - minEocdSize - maxCommentLen);
  let eocdOffset = -1;
  for (let i = buffer.length - minEocdSize; i >= searchStart; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new AppError(422, 'PARSE_FAILED', 'Invalid Office archive: missing ZIP end-of-central-directory.');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new AppError(422, 'PARSE_FAILED', `Archive exceeds max entry limit (${MAX_ZIP_ENTRIES}).`);
  }
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  if (cdOffset + cdSize > buffer.length) {
    throw new AppError(422, 'PARSE_FAILED', 'Invalid Office archive: corrupt central directory bounds.');
  }

  const out = new Map<string, string>();
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new AppError(422, 'PARSE_FAILED', 'Invalid Office archive: corrupt central directory entry.');
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd > buffer.length) {
      throw new AppError(422, 'PARSE_FAILED', 'Invalid Office archive: truncated entry filename.');
    }
    const name = buffer.subarray(cursor + 46, nameEnd).toString('utf8');
    cursor = nameEnd + extraLen + commentLen;

    if (name.includes('..') || name.startsWith('/')) {
      throw new AppError(422, 'PARSE_FAILED', 'Archive entry contains unsafe path traversal.');
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
      throw new AppError(422, 'PARSE_FAILED', 'Archive exceeds maximum safe uncompressed size.');
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_ZIP_COMPRESSION_RATIO) {
      throw new AppError(422, 'PARSE_FAILED', 'Archive rejected: suspicious compression ratio (zip-bomb protection).');
    }

    const matches = wantedPaths.some((re) => re.test(name));
    if (!matches) continue;

    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) {
      throw new AppError(422, 'PARSE_FAILED', `Archive entry ${name} exceeds safe size limit.`);
    }
    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new AppError(422, 'PARSE_FAILED', 'Invalid Office archive: corrupt local file header.');
    }
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      throw new AppError(422, 'PARSE_FAILED', 'Invalid Office archive: truncated entry payload.');
    }

    const rawSlice = buffer.subarray(dataStart, dataEnd);
    let inflated: Buffer;
    if (method === 0) {
      inflated = rawSlice;
    } else if (method === 8) {
      inflated = zlib.inflateRawSync(rawSlice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
    } else {
      throw new AppError(422, 'PARSE_FAILED', `Unsupported ZIP compression method (${method}).`);
    }
    if (inflated.length > MAX_ZIP_ENTRY_BYTES) {
      throw new AppError(422, 'PARSE_FAILED', `Decompressed entry ${name} exceeds safe size limit.`);
    }
    out.set(name, inflated.toString('utf8'));
  }

  return out;
}

function parsePlainText(buffer: Buffer): ParsedSegment[] {
  const text = normalizeKnowledgeText(buffer.toString('utf8'));
  if (!text) return [];
  return [{ text, headingPath: null, pageNumber: null, sheetRange: null }];
}

function parseMarkdown(buffer: Buffer): ParsedSegment[] {
  const text = normalizeKnowledgeText(buffer.toString('utf8'));
  if (!text) return [];

  const lines = text.split('\n');
  const headingStack: Array<{ level: number; title: string }> = [];
  const segments: ParsedSegment[] = [];
  let currentLines: string[] = [];

  const flush = () => {
    const joined = currentLines.join('\n').trim();
    if (joined) {
      segments.push({
        text: joined,
        headingPath: headingStack.length > 0 ? headingStack.map((h) => h.title).join(' > ') : null,
        pageNumber: null,
        sheetRange: null,
      });
    }
    currentLines = [];
  };

  for (const line of lines) {
    const m = /^(#{1,6})\s+(.+)$/.exec(line);
    if (m) {
      flush();
      const level = m[1]!.length;
      const title = m[2]!.trim();
      while (headingStack.length > 0 && headingStack[headingStack.length - 1]!.level >= level) {
        headingStack.pop();
      }
      headingStack.push({ level, title });
      currentLines.push(line);
    } else {
      currentLines.push(line);
    }
  }
  flush();
  return segments;
}

function parseJson(buffer: Buffer): ParsedSegment[] {
  const raw = buffer.toString('utf8').replace(/^\uFEFF/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError(422, 'PARSE_FAILED', 'Invalid JSON content.');
  }
  const pretty = normalizeKnowledgeText(JSON.stringify(parsed, null, 2));
  if (!pretty) return [];
  return [{ text: pretty, headingPath: null, pageNumber: null, sheetRange: null }];
}

function parseCsv(buffer: Buffer): ParsedSegment[] {
  const text = normalizeKnowledgeText(buffer.toString('utf8'));
  if (!text) return [];
  const rows = text.split('\n').filter((line) => line.trim().length > 0);
  if (rows.length === 0) return [];
  const header = rows[0]!;
  if (rows.length <= 50) {
    return [{ text: rows.join('\n'), headingPath: null, pageNumber: null, sheetRange: `rows 1-${rows.length}` }];
  }
  const segments: ParsedSegment[] = [];
  const batchSize = 50;
  for (let i = 1; i < rows.length; i += batchSize) {
    const end = Math.min(rows.length - 1, i + batchSize - 1);
    const body = [header, ...rows.slice(i, end + 1)].join('\n');
    segments.push({
      text: body,
      headingPath: null,
      pageNumber: null,
      sheetRange: `rows ${i + 1}-${end + 1}`,
    });
  }
  return segments;
}

function parseDocx(buffer: Buffer): ParsedSegment[] {
  const entries = readZipEntriesBounded(buffer, [/^word\/document\.xml$/]);
  const docXml = entries.get('word/document.xml');
  if (!docXml) {
    throw new AppError(422, 'PARSE_FAILED', 'DOCX archive does not contain word/document.xml.');
  }
  rejectDangerousXml(docXml);

  const paragraphs: string[] = [];
  const pRe = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(docXml)) !== null) {
    const inner = pm[1]!;
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    const parts: string[] = [];
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(inner)) !== null) {
      parts.push(decodeXmlEntities(tm[1]!));
    }
    const line = parts.join('').trim();
    if (line) paragraphs.push(line);
  }
  const normalized = normalizeKnowledgeText(paragraphs.join('\n'));
  if (!normalized) {
    throw new AppError(422, 'PARSE_FAILED', 'DOCX document contained no readable text.');
  }
  return [{ text: normalized, headingPath: null, pageNumber: null, sheetRange: null }];
}

function parseXlsx(buffer: Buffer): ParsedSegment[] {
  const entries = readZipEntriesBounded(buffer, [
    /^xl\/sharedStrings\.xml$/,
    /^xl\/worksheets\/sheet\d+\.xml$/,
  ]);

  const sharedStrings: string[] = [];
  const ssXml = entries.get('xl/sharedStrings.xml');
  if (ssXml) {
    rejectDangerousXml(ssXml);
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let sim: RegExpExecArray | null;
    while ((sim = siRe.exec(ssXml)) !== null) {
      const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      const parts: string[] = [];
      let tm: RegExpExecArray | null;
      while ((tm = tRe.exec(sim[1]!)) !== null) {
        parts.push(decodeXmlEntities(tm[1]!));
      }
      sharedStrings.push(parts.join(''));
    }
  }

  const sheetNames = Array.from(entries.keys())
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort();
  if (sheetNames.length === 0) {
    throw new AppError(422, 'PARSE_FAILED', 'XLSX archive contains no readable worksheets.');
  }

  const segments: ParsedSegment[] = [];
  for (const sheetPath of sheetNames) {
    const sheetXml = entries.get(sheetPath)!;
    rejectDangerousXml(sheetXml);
    const sheetLabel = sheetPath.replace(/^xl\/worksheets\//, '').replace(/\.xml$/, '');
    const lines: string[] = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rm: RegExpExecArray | null;
    while ((rm = rowRe.exec(sheetXml)) !== null) {
      const cells: string[] = [];
      const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cm: RegExpExecArray | null;
      while ((cm = cRe.exec(rm[1]!)) !== null) {
        const attrs = cm[1]!;
        const body = cm[2]!;
        const isShared = /\bt="s"/.test(attrs);
        const isInline = /\bt="inlineStr"/.test(attrs);
        if (isInline) {
          const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body);
          if (tMatch) cells.push(decodeXmlEntities(tMatch[1]!));
        } else {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
          if (vMatch) {
            const rawVal = decodeXmlEntities(vMatch[1]!);
            if (isShared) {
              const idx = Number(rawVal);
              cells.push(Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx]! : rawVal);
            } else {
              cells.push(rawVal);
            }
          }
        }
      }
      if (cells.length > 0) lines.push(cells.join(', '));
    }
    const text = normalizeKnowledgeText(lines.join('\n'));
    if (text) {
      segments.push({ text, headingPath: null, pageNumber: null, sheetRange: sheetLabel });
    }
  }

  if (segments.length === 0) {
    throw new AppError(422, 'PARSE_FAILED', 'XLSX worksheets contained no readable cell text.');
  }
  return segments;
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

/**
 * Safe minimal readable-text extractor for uncompressed or FlateDecode text PDFs.
 * Never fabricates text for scanned, encrypted, or binary-only PDFs — throws 422 PARSE_FAILED.
 */
function parsePdfReadableStreams(buffer: Buffer): ParsedSegment[] {
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new AppError(422, 'PARSE_FAILED', 'Invalid PDF header.');
  }
  const latin1 = buffer.toString('latin1');
  if (/\/Encrypt\b/.test(latin1)) {
    throw new AppError(422, 'PARSE_FAILED', 'Encrypted PDFs cannot be ingested without decryption.');
  }

  const extractedPages: string[] = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  let inspected = 0;

  while ((match = streamRe.exec(latin1)) !== null && inspected < 128) {
    inspected++;
    const streamStart = match.index + match[0].indexOf(match[1]!);
    const streamBytes = buffer.subarray(streamStart, streamStart + match[1]!.length);
    const headerSlice = latin1.slice(Math.max(0, match.index - 200), match.index);
    let content = '';
    if (/\/FlateDecode\b/.test(headerSlice)) {
      try {
        content = zlib.inflateSync(streamBytes, { maxOutputLength: MAX_ZIP_ENTRY_BYTES }).toString('latin1');
      } catch {
        continue;
      }
    } else {
      content = streamBytes.toString('latin1');
    }

    const parts: string[] = [];
    const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let tm: RegExpExecArray | null;
    while ((tm = tjRe.exec(content)) !== null) {
      parts.push(unescapePdfLiteral(tm[1]!));
    }
    const tjArrRe = /\[([\s\S]*?)\]\s*TJ/g;
    let am: RegExpExecArray | null;
    while ((am = tjArrRe.exec(content)) !== null) {
      const innerRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let im: RegExpExecArray | null;
      const lineParts: string[] = [];
      while ((im = innerRe.exec(am[1]!)) !== null) {
        lineParts.push(unescapePdfLiteral(im[1]!));
      }
      if (lineParts.length > 0) parts.push(lineParts.join(''));
    }

    const cleaned = normalizeKnowledgeText(parts.join('\n'));
    if (cleaned.length >= 2) {
      extractedPages.push(cleaned);
    }
  }

  if (extractedPages.length === 0) {
    throw new AppError(
      422,
      'PARSE_FAILED',
      'PDF contains no extractable text streams (scanned/image-only PDFs require OCR before ingestion).'
    );
  }

  return extractedPages.map((text, idx) => ({
    text,
    headingPath: null,
    pageNumber: idx + 1,
    sheetRange: null,
  }));
}

export async function parseKnowledgeDocument(input: {
  buffer: Buffer;
  mimeType: string;
  timeoutMs?: number;
  pdfExtractor?: PdfTextExtractor;
}): Promise<ParsedDocumentResult> {
  if (!KNOWLEDGE_ALLOWED_MIMES.has(input.mimeType)) {
    throw new AppError(422, 'UNSUPPORTED_MIME_TYPE', `Unsupported knowledge MIME type: ${input.mimeType}`);
  }
  if (!input.buffer || input.buffer.length === 0) {
    throw new AppError(422, 'PARSE_FAILED', 'Document payload is empty.');
  }

  const timeoutMs = input.timeoutMs ?? PARSE_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const runParse = async (): Promise<{ segments: ParsedSegment[]; parserName: string }> => {
    switch (input.mimeType) {
      case 'text/plain':
        return { segments: parsePlainText(input.buffer), parserName: 'plain_utf8' };
      case 'text/markdown':
        return { segments: parseMarkdown(input.buffer), parserName: 'markdown_headings' };
      case 'application/json':
        return { segments: parseJson(input.buffer), parserName: 'json_canonical' };
      case 'text/csv':
        return { segments: parseCsv(input.buffer), parserName: 'csv_batched_rows' };
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        return { segments: parseDocx(input.buffer), parserName: 'docx_bounded_zip_xml' };
      case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
        return { segments: parseXlsx(input.buffer), parserName: 'xlsx_bounded_zip_xml' };
      case 'application/pdf': {
        const segments = input.pdfExtractor
          ? await input.pdfExtractor(input.buffer)
          : parsePdfReadableStreams(input.buffer);
        return {
          segments,
          parserName: input.pdfExtractor ? 'pdf_custom_extractor' : 'pdf_readable_streams',
        };
      }
      default:
        throw new AppError(422, 'UNSUPPORTED_MIME_TYPE', `Unsupported MIME type: ${input.mimeType}`);
    }
  };

  let result: { segments: ParsedSegment[]; parserName: string };
  try {
    result = await Promise.race([
      runParse(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new AppError(422, 'PARSE_TIMEOUT', 'Document parsing timed out.')),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }

  const normalizedSegments = result.segments
    .map((s) => ({ ...s, text: normalizeKnowledgeText(s.text) }))
    .filter((s) => s.text.length > 0);

  if (normalizedSegments.length === 0) {
    throw new AppError(422, 'PARSE_FAILED', 'Document yielded no readable text after normalization.');
  }

  const normalizedText = normalizeKnowledgeText(normalizedSegments.map((s) => s.text).join('\n\n'));
  if (normalizedText.length > MAX_EXTRACTED_CHARS) {
    throw new AppError(
      422,
      'PARSE_LIMIT_EXCEEDED',
      `Extracted text exceeds max character limit (${MAX_EXTRACTED_CHARS}).`
    );
  }

  return {
    normalizedText,
    contentSha256: computeContentSha256(normalizedText),
    segments: normalizedSegments,
    parserName: result.parserName,
    warnings: [],
  };
}
