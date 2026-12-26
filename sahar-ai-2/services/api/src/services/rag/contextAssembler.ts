import type { RagExtendedCitation, RagRetrievedChunk } from '@sahar-ai/contracts';
import {
  estimateTokenCount,
  fenceUntrustedKnowledgeContent,
  scanChunkForPromptInjection,
} from '../knowledge/index.js';
import type { RerankedRagChunk } from './reranker.js';

export interface AssembledRagContext {
  chunks: RagRetrievedChunk[];
  citations: RagExtendedCitation[];
  fencedContextText: string;
  tokenEstimate: number;
  droppedBelowMinScore: number;
  droppedForBudget: number;
  injectionWarningCount: number;
  insufficientEvidence: boolean;
  topScore: number | null;
  contextMs: number;
}

function buildSnippet(content: string, maxLen = 240): string {
  const cleaned = content.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Applies `minScore` filtering, `topK` cap, strict token budgeting, prompt-injection
 * fencing, and deterministic `[cite:1]..[cite:N]` citation binding.
 */
export function assembleRagContext(input: {
  ranked: RerankedRagChunk[];
  topK: number;
  minScore: number;
  tokenBudget: number;
}): AssembledRagContext {
  const started = Date.now();
  const topScore = input.ranked.length > 0 ? input.ranked[0]!.rerankScore : null;

  let droppedBelowMinScore = 0;
  const qualifying: RerankedRagChunk[] = [];
  for (const item of input.ranked) {
    if (item.rerankScore < input.minScore) {
      droppedBelowMinScore++;
      continue;
    }
    qualifying.push(item);
  }

  const chunks: RagRetrievedChunk[] = [];
  const citations: RagExtendedCitation[] = [];
  const fencedBlocks: string[] = [];

  let usedTokens = 0;
  let droppedForBudget = 0;
  let injectionWarningCount = 0;

  for (const item of qualifying) {
    if (chunks.length >= input.topK) break;

    const handle = `[cite:${chunks.length + 1}]`;
    // Defense-in-depth: re-scan at retrieval time in case new rules were added post-ingestion
    const liveScan = scanChunkForPromptInjection(item.content);
    const injectionWarning = item.injectionWarning || liveScan.injectionWarning;
    const injectionPatterns = Array.from(
      new Set([...item.injectionPatterns, ...liveScan.injectionPatterns])
    );

    const fenced = fenceUntrustedKnowledgeContent(item.content, {
      documentId: item.documentId,
      versionId: item.versionId,
      chunkIndex: item.chunkIndex,
      headingPath: item.headingPath,
      injectionWarning,
    });

    const header = [
      `SOURCE ${handle}`,
      `title="${item.title.replace(/"/g, "'")}"`,
      item.pageNumber !== null ? `page=${item.pageNumber}` : null,
      item.headingPath ? `section="${item.headingPath.replace(/"/g, "'")}"` : null,
      item.sheetRange ? `sheet="${item.sheetRange.replace(/"/g, "'")}"` : null,
      injectionWarning ? 'WARNING=untrusted_possible_injection' : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const block = `${header}\n${fenced}`;
    const blockTokens = estimateTokenCount(block);

    if (usedTokens + blockTokens > input.tokenBudget) {
      droppedForBudget++;
      continue;
    }

    usedTokens += blockTokens;
    if (injectionWarning) injectionWarningCount++;

    const citation: RagExtendedCitation = {
      handle,
      kbId: item.kbId,
      documentId: item.documentId,
      versionId: item.versionId,
      versionNumber: item.versionNumber,
      chunkId: item.chunkId,
      title: item.title,
      pageNumber: item.pageNumber,
      headingPath: item.headingPath,
      sheetRange: item.sheetRange,
      snippet: buildSnippet(item.content),
      score: item.rerankScore,
      retrievalMethod: item.retrievalMethod,
      semanticRank: item.semanticRank,
      lexicalRank: item.lexicalRank,
      semanticScore: item.semanticScore,
      lexicalScore: item.lexicalScore,
      rrfScore: item.rrfScore,
      rerankScore: item.rerankScore,
      injectionWarning,
      injectionPatterns,
    };

    citations.push(citation);
    chunks.push({
      ...citation,
      content: item.content,
      tokenCount: item.tokenCount || estimateTokenCount(item.content),
      chunkIndex: item.chunkIndex,
      contentSha256: item.contentSha256,
    });
    fencedBlocks.push(block);
  }

  return {
    chunks,
    citations,
    fencedContextText: fencedBlocks.join('\n\n'),
    tokenEstimate: usedTokens,
    droppedBelowMinScore,
    droppedForBudget,
    injectionWarningCount,
    insufficientEvidence: chunks.length === 0,
    topScore,
    contextMs: Date.now() - started,
  };
}
