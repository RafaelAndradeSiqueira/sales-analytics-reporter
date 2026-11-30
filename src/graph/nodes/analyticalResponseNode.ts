import { AIMessage } from 'langchain';
import { OpenRouterService } from '../../services/openrouterService.ts';
import type { GraphState } from '../graph.ts';
import { detectLanguage } from '../../utils/language.ts';
import {
  AnalyticalResponseSchema,
  FALLBACK_ANSWERS,
  getErrorResponsePrompt,
  getMultiStepSynthesisPrompt,
  getNoResultsPrompt,
  getSystemPrompt,
  getUserPromptTemplate,
} from '../../prompts/v1/analyticalResponse.ts';

function buildResponse(answer: string, followUpQuestions: string[] = []): Partial<GraphState> {
  return {
    messages: [new AIMessage(answer)],
    answer,
    followUpQuestions,
  };
}

function fallbackFor(state: GraphState) {
  return FALLBACK_ANSWERS[detectLanguage(state.question ?? '')];
}

function isMultiStepSynthesis(state: GraphState): boolean {
  return Boolean(
    state.isMultiStep &&
    state.subResults?.length &&
    state.subQuestions?.length &&
    state.subQueries?.length
  );
}

function buildSuccessPrompt(state: GraphState): string {
  if (!isMultiStepSynthesis(state)) {
    return getUserPromptTemplate(state.question!, state.query!, JSON.stringify(state.dbResults));
  }

  const steps = state.subResults!.map((results, index) => ({
    stepNumber: index + 1,
    question: state.subQuestions![index],
    query: state.subQueries![index],
    results: JSON.stringify(results),
  }));

  return getMultiStepSynthesisPrompt(state.question!, steps);
}

async function handleErrorResponse(state: GraphState, llmClient: OpenRouterService): Promise<Partial<GraphState>> {
  const { data } = await llmClient.generateStructured(
    getSystemPrompt(),
    getErrorResponsePrompt(state.question),
    AnalyticalResponseSchema,
  );

  if (!data) {
    return buildResponse(fallbackFor(state).error);
  }

  return buildResponse(data.answer, data.followUpQuestions);
}

async function handleNoResultsResponse(state: GraphState, llmClient: OpenRouterService): Promise<Partial<GraphState>> {
  const { data, error } = await llmClient.generateStructured(
    getSystemPrompt(),
    getNoResultsPrompt(state.question ?? '', state.query ?? 'N/A'),
    AnalyticalResponseSchema,
  );

  if (!data) {
    return {
      ...buildResponse(fallbackFor(state).noResults),
      error: `No-results response generation failed: ${error ?? 'Unknown error'}`,
    };
  }

  return buildResponse(data.answer, data.followUpQuestions);
}

async function handleSuccessResponse(state: GraphState, llmClient: OpenRouterService): Promise<Partial<GraphState>> {
  const { data, error } = await llmClient.generateStructured(
    getSystemPrompt(),
    buildSuccessPrompt(state),
    AnalyticalResponseSchema,
  );

  if (!data) {
    return {
      ...buildResponse(fallbackFor(state).error),
      error: `Response generation failed: ${error ?? 'Unknown error'}`,
    };
  }

  return buildResponse(data.answer, data.followUpQuestions);
}

export function createAnalyticalResponseNode(llmClient: OpenRouterService) {
  return async (state: GraphState): Promise<Partial<GraphState>> => {
    try {
      if (state.error) {
        return await handleErrorResponse(state, llmClient);
      }

      if (!state.dbResults?.length) {
        return await handleNoResultsResponse(state, llmClient);
      }

      return await handleSuccessResponse(state, llmClient);
    } catch (error) {
      return {
        ...buildResponse(fallbackFor(state).error),
        error: `Response generation failed: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  };
}
