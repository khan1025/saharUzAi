import crypto from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import type { ParsedSegment } from './parser.js';
import { scanChunkForPromptInjection } from './injectionScanner.js';

export const MAX_CHUNKS_PER_DOCUMENT = 2000;

export interface ChunkingConfig {
  chunkSizeTokens: number;
  chunkOverlapTokens: number;
  maxChunks?: number;
}

export interface GeneratedKnowledgeChunk {
  chunkIndex: number;
  content: string;
  contentSha256: string;
  headingPath: string | null;
  pageNumber: number | null;
  sheetRange: string | null;
  charStart: number;
  charEnd: number;
  tokenCount: number;
  injectionWarning: boolean;
  injectionPatterns: string[];
}

/** Deterministic token estimator (~4 chars per token for mixed Latin/Cyrillic/Uzbek text). */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function splitSegmentIntoUnits(text: string, maxUnitChars: number): Array<{ text: string; start: number; end: number }> {
  const units: Array<{ text: string; start: number; end: number }> = [];
  const paraRe = /\n\n+/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushSlice = (rawStart: number, rawEnd: number) => {
    let start = rawStart;
    let end = rawEnd;
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    if (start >= end) return;

    const pieceLen = end - start;
    if (pieceLen <= maxUnitChars) {
      units.push({ text: text.slice(start, end), start, end });
      return;
    }

    // Hard split long single paragraph along word/newline boundaries deterministically
    let cursor = start;
    while (cursor < end) {
      let nextEnd = Math.min(end, cursor + maxUnitChars);
      if (nextEnd < end) {
        const wsIdx = text.lastIndexOf(' ', nextEnd);
        if (wsIdx > cursor + Math.floor(maxUnitChars * 0.5)) {
          nextEnd = wsIdx;
        }
      }
      const slice = text.slice(cursor, nextEnd).trim();
      if (slice) {
        units.push({ text: slice, start: cursor, end: nextEnd });
      }
      cursor = nextEnd;
      while (cursor < end && /\s/.test(text[cursor]!)) cursor++;
    }
  };

  while ((match = paraRe.exec(text)) !== null) {
    pushSlice(lastIndex, match.index);
    lastIndex = match.index + match[0].length;
  }
  pushSlice(lastIndex, text.length);

  return units;
}

/**
 * Deterministic structure-aware chunker.
 * Identical input segments + config always produce identical chunk indexes, offsets, and hashes.
 */
export function chunkKnowledgeSegments(
  segments: ParsedSegment[],
  config: ChunkingConfig
): GeneratedKnowledgeChunk[] {
  const chunkSizeTokens = Math.min(Math.max(Math.floor(config.chunkSizeTokens), 128), 2048);
  const chunkOverlapTokens = Math.min(
    Math.max(Math.floor(config.chunkOverlapTokens), 0),
    chunkSizeTokens - 1
  );
  const maxChunks = config.maxChunks ?? MAX_CHUNKS_PER_DOCUMENT;
  const maxChars = chunkSizeTokens * 4;
  const overlapChars = chunkOverlapTokens * 4;

  const chunks: GeneratedKnowledgeChunk[] = [];
  let globalOffset = 0;

  for (const segment of segments) {
    const segText = segment.text;
    const units = splitSegmentIntoUnits(segText, maxChars);
    if (units.length === 0) continue;

    let bufferUnits: Array<{ text: string; start: number; end: number }> = [];
    let bufferChars = 0;

    const emit = () => {
      if (bufferUnits.length === 0) return;
      const content = bufferUnits.map((u) => u.text).join('\n\n').trim();
      if (!content) return;

      if (chunks.length >= maxChunks) {
        throw new AppError(
          422,
          'CHUNK_LIMIT_EXCEEDED',
          `Document exceeds max chunk limit (${maxChunks}).`
        );
      }

      const first = bufferUnits[0]!;
      const last = bufferUnits[bufferUnits.length - 1]!;
      const scan = scanChunkForPromptInjection(content);
      const contentSha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex');

      chunks.push({
        chunkIndex: chunks.length,
        content,
        contentSha256,
        headingPath: segment.headingPath,
        pageNumber: segment.pageNumber,
        sheetRange: segment.sheetRange,
        charStart: globalOffset + first.start,
        charEnd: globalOffset + last.end,
        tokenCount: estimateTokenCount(content),
        injectionWarning: scan.injectionWarning,
        injectionPatterns: scan.injectionPatterns,
      });
    };

    for (const unit of units) {
      const sepCost = bufferUnits.length > 0 ? 2 : 0;
      if (bufferUnits.length > 0 && bufferChars + sepCost + unit.text.length > maxChars) {
        emit();

        // Keep tail overlap deterministically (character-bounded)
        const nextBuffer: Array<{ text: string; start: number; end: number }> = [];
        let keptChars = 0;
        if (overlapChars > 0) {
          for (let i = bufferUnits.length - 1; i >= 0; i--) {
            const candidate = bufferUnits[i]!;
            const nextSep = nextBuffer.length > 0 ? 2 : 0;
            if (keptChars + nextSep + candidate.text.length > overlapChars) break;
            nextBuffer.unshift(candidate);
            keptChars += nextSep + candidate.text.length;
          }
        }
        bufferUnits = nextBuffer;
        bufferChars = keptChars;
      }

      const addedSep = bufferUnits.length > 0 ? 2 : 0;
      bufferUnits.push(unit);
      bufferChars += addedSep + unit.text.length;
    }

    emit();
    globalOffset += segText.length + 2;
  }

  return chunks;
}
