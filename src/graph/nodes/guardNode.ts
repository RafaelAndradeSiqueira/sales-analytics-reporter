import { AIMessage } from 'langchain';
import config from '../../config.ts';
import {
  GuardDecisionSchema,
  getSystemPrompt,
  getUserPromptTemplate,
  type GuardCategory,
} from '../../prompts/v1/guardPolicy.ts';
import { GUARD_RESPONSES } from '../../prompts/v1/guardResponses.ts';
import { OpenRouterService } from '../../services/openrouterService.ts';
import { detectLanguage, type Language } from '../../utils/language.ts';
import type { GraphState } from '../graph.ts';

type BlockReason = Exclude<GuardCategory, 'ALLOWED'> | 'TOO_LONG' | 'GUARD_UNAVAILABLE';

function answerFor(reason: BlockReason, language: Language): string {
  const texts = GUARD_RESPONSES[language];
  switch (reason) {
    case 'META_HELP':
      return texts.help;
    case 'PII_BULK':
      return texts.pii;
    case 'GUARD_UNAVAILABLE':
      return texts.unavailable;
    default:
      return texts.blocked;
  }
}

function buildBlockedState(reason: BlockReason, language: Language, guardReason: string): Partial<GraphState> {
  const answer = answerFor(reason, language);
  return {
    guardBlocked: true,
    guardCategory: reason,
    guardReason,
    answer,
    followUpQuestions: GUARD_RESPONSES[language].followUps,
    messages: [new AIMessage(answer)],
  };
}

export function createGuardNode(guardClient: OpenRouterService) {
  return async (state: GraphState): Promise<Partial<GraphState>> => {
    const question = state.question ?? '';

    if (!config.guard.enabled) {
      return { guardBlocked: false, guardCategory: 'ALLOWED' };
    }

    if (question.length > config.guard.maxQuestionLength) {
      return buildBlockedState(
        'TOO_LONG',
        detectLanguage(question),
        `Question has ${question.length} characters (limit ${config.guard.maxQuestionLength})`,
      );
    }

    const { data, error } = await guardClient.generateJson(
      getSystemPrompt(),
      getUserPromptTemplate(question),
      GuardDecisionSchema,
    );

    if (error || !data) {
      const guardReason = error ?? 'Empty guard response';
      if (config.guard.failMode === 'open') {
        return { guardBlocked: false, guardCategory: 'GUARD_UNAVAILABLE', guardReason };
      }
      return buildBlockedState('GUARD_UNAVAILABLE', detectLanguage(question), guardReason);
    }

    if (data.category === 'ALLOWED') {
      return { guardBlocked: false, guardCategory: 'ALLOWED', guardReason: data.reason };
    }

    return buildBlockedState(data.category, detectLanguage(question, data.language), data.reason ?? '');
  };
}
