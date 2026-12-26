import type {
  AssembledContextResult,
  ConversationSummaryDto,
  MessageDto,
  Phase2ChatMessage,
  ProviderAdapterType,
  RetrievedMemoryResult,
} from '@sahar-ai/contracts';
import { fenceMemoriesAsUntrustedContext } from '../memory/memoryService.js';

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Provider-specific message conversion adapter so switching between Gemini, Anthropic,
 * OpenAI-compatible, and Custom HTTP providers mid-conversation NEVER loses context.
 */
export function adaptMessagesForProvider(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  adapterType: ProviderAdapterType
): Phase2ChatMessage[] {
  if (adapterType === 'anthropic' || adapterType === 'gemini') {
    // Consolidate multiple system messages into a single leading system block
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const rest = messages.filter((m) => m.role !== 'system');
    // Merge consecutive same-role turns so strict alternating APIs never reject the payload
    const merged: Phase2ChatMessage[] = [];
    for (const msg of rest) {
      const prev = merged[merged.length - 1];
      if (prev && prev.role === msg.role) {
        prev.content = `${prev.content}\n\n${msg.content}`;
      } else {
        merged.push({ role: msg.role, content: msg.content });
      }
    }
    return systemText ? [{ role: 'system', content: systemText }, ...merged] : merged;
  }

  // OpenAI-compatible & Custom HTTP accept standard role-tagged history
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

/**
 * Assembles context under a strict token budget:
 * 1. Base system instructions
 * 2. Fenced untrusted long-term memories
 * 3. Conversation summary (reference only; never overrides original verified records)
 * 4. Most recent messages fitting remaining token budget (compresses older turns cleanly)
 */
export function assembleContext(input: {
  baseSystemPrompt?: string;
  history: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }>;
  summary?: ConversationSummaryDto | null;
  memories?: RetrievedMemoryResult[];
  contextWindowTokens?: number | null;
  reserveOutputTokens?: number;
}): AssembledContextResult {
  const windowLimit = input.contextWindowTokens && input.contextWindowTokens > 1024 ? input.contextWindowTokens : 32_000;
  const reserve = input.reserveOutputTokens ?? 1_500;
  const tokenBudget = Math.max(1_000, windowLimit - reserve);

  const systemParts: string[] = [];
  if (input.baseSystemPrompt?.trim()) {
    systemParts.push(input.baseSystemPrompt.trim());
  }

  const retrievedMemories = input.memories ?? [];
  if (retrievedMemories.length > 0) {
    systemParts.push(fenceMemoriesAsUntrustedContext(retrievedMemories));
  }

  let includedSummary = false;
  if (input.summary?.shortTermSummary || input.summary?.longTermSummary || input.summary?.currentTaskState) {
    includedSummary = true;
    const escapeSummaryField = (value: string) =>
      value
        .replace(/<\/?conversation_summary_reference>/gi, '[escaped_tag]')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

    const summaryLines = [
      '<conversation_summary_reference>',
      'Reference summary of earlier turns (does NOT override original verified messages or records):',
      input.summary.shortTermSummary
        ? `Short summary: ${escapeSummaryField(input.summary.shortTermSummary)}`
        : '',
      input.summary.longTermSummary
        ? `Long summary: ${escapeSummaryField(input.summary.longTermSummary)}`
        : '',
      input.summary.importantDecisions.length > 0
        ? `Decisions: ${input.summary.importantDecisions.map(escapeSummaryField).join('; ')}`
        : '',
      input.summary.unresolvedQuestions.length > 0
        ? `Unresolved: ${input.summary.unresolvedQuestions.map(escapeSummaryField).join('; ')}`
        : '',
      input.summary.currentTaskState
        ? `Current task: ${escapeSummaryField(input.summary.currentTaskState)}`
        : '',
      '</conversation_summary_reference>',
    ].filter(Boolean);
    systemParts.push(summaryLines.join('\n'));
  }

  const systemInstructions = systemParts.join('\n\n');
  let usedTokens = estimateTokens(systemInstructions);

  // Normalize tool messages into assistant-visible context note so every provider accepts history
  const normalizedHistory: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> =
    input.history.map((m) =>
      m.role === 'tool'
        ? { role: 'assistant', content: `[Tool Output]: ${m.content}` }
        : { role: m.role, content: m.content }
    );

  // Select most recent turns first until token budget is reached
  const selectedReverse: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  let droppedMessageCount = 0;

  for (let i = normalizedHistory.length - 1; i >= 0; i--) {
    const msg = normalizedHistory[i]!;
    const msgTokens = estimateTokens(msg.content) + 8;
    if (usedTokens + msgTokens <= tokenBudget || selectedReverse.length === 0) {
      selectedReverse.push(msg);
      usedTokens += msgTokens;
    } else {
      droppedMessageCount++;
    }
  }

  const selected = selectedReverse.reverse();
  const assembledMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  if (systemInstructions) {
    assembledMessages.push({ role: 'system', content: systemInstructions });
  }
  assembledMessages.push(...selected);

  return {
    systemInstructions,
    messages: assembledMessages,
    estimatedTokens: usedTokens,
    tokenBudget,
    compressed: droppedMessageCount > 0,
    droppedMessageCount,
    includedSummary,
    retrievedMemories,
  };
}

/**
 * Generates a deterministic, non-destructive conversation summary without calling
 * external paid LLMs or overwriting any original verified message record.
 */
export function buildStructuredSummary(
  messages: Array<Pick<MessageDto, 'role' | 'content'>>
): Omit<ConversationSummaryDto, 'updatedAt'> {
  const userMsgs = messages.filter((m) => m.role === 'user').map((m) => m.content.trim()).filter(Boolean);
  const assistantMsgs = messages.filter((m) => m.role === 'assistant').map((m) => m.content.trim()).filter(Boolean);

  const decisions = messages
    .map((m) => m.content.trim())
    .filter((c) => /(decided|decision|approved|agreed|qaror|утвердили|решили)/i.test(c))
    .slice(-5)
    .map((c) => c.slice(0, 180));

  const unresolved = userMsgs
    .filter((c) => c.includes('?'))
    .slice(-5)
    .map((c) => c.slice(0, 180));

  const latestUser = userMsgs[userMsgs.length - 1];
  const latestAssistant = assistantMsgs[assistantMsgs.length - 1];

  const shortTermSummary =
    messages.length === 0
      ? null
      : `${messages.length} message(s). Latest topic: ${(latestUser ?? '').slice(0, 160)}`;

  const longTermSummary =
    userMsgs.length === 0
      ? null
      : userMsgs
          .slice(0, 6)
          .map((m) => m.slice(0, 120))
          .join(' | ')
          .slice(0, 600);

  const currentTaskState = latestAssistant
    ? `Responded to "${(latestUser ?? '').slice(0, 80)}"`
    : latestUser
      ? `Awaiting response for "${latestUser.slice(0, 80)}"`
      : null;

  return {
    shortTermSummary,
    longTermSummary,
    importantDecisions: decisions,
    unresolvedQuestions: unresolved,
    currentTaskState,
  };
}
