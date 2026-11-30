import {
  StateGraph,
  START,
  END,
  MessagesZodMeta,
} from '@langchain/langgraph';
import { withLangGraph } from "@langchain/langgraph/zod";

import { z } from 'zod/v3';
import type { BaseMessage } from '@langchain/core/messages';

import { Neo4jService } from '../services/neo4jService.ts';
import { OpenRouterService } from '../services/openrouterService.ts';

import { createCypherGeneratorNode } from './nodes/cypherGeneratorNode.ts';
import { createCypherExecutorNode } from './nodes/cypherExecutorNode.ts';
import { createCypherCorrectionNode } from './nodes/cypherCorrectionNode.ts';
import { createQueryPlannerNode } from './nodes/queryPlannerNode.ts';
import { createAnalyticalResponseNode } from './nodes/analyticalResponseNode.ts';
import { createExtractQuestionNode } from './nodes/extractQuestionNode.ts';
import { createGuardNode } from './nodes/guardNode.ts';

const SalesStateAnnotation = z.object({
  messages: withLangGraph(
    z.custom<BaseMessage[]>(),
    MessagesZodMeta),
  question: z.string().optional(),

  guardBlocked: z.boolean().optional(),
  guardCategory: z.string().optional(),
  guardReason: z.string().optional(),

  query: z.string().optional(),
  originalQuery: z.string().optional(),

  dbResults: z.array(z.any()).optional(),

  correctionAttempts: z.number().optional(),
  validationError: z.string().optional(),
  needsCorrection: z.boolean().optional(),

  isMultiStep: z.boolean().optional(),
  subQuestions: z.array(z.string()).optional(),
  currentStep: z.number().optional(),
  subQueries: z.array(z.string()).optional(),
  subResults: z.array(z.array(z.any())).optional(),

  answer: z.string().optional(),
  followUpQuestions: z.array(z.string()).optional(),

  error: z.string().optional(),
});

export type GraphState = z.infer<typeof SalesStateAnnotation>;

export function buildSalesGraph(
  llmClient: OpenRouterService,
  neo4jService: Neo4jService,
  guardClient: OpenRouterService,
) {
  const workflow = new StateGraph({
    stateSchema: SalesStateAnnotation,
  })
    .addNode('extractQuestion', createExtractQuestionNode())
    .addNode('guard', createGuardNode(guardClient))
    .addNode('queryPlanner', createQueryPlannerNode(llmClient))
    .addNode('cypherGenerator', createCypherGeneratorNode(llmClient, neo4jService))
    .addNode('cypherExecutor', createCypherExecutorNode(neo4jService))
    .addNode('cypherCorrection', createCypherCorrectionNode(llmClient, neo4jService))
    .addNode('analyticalResponse', createAnalyticalResponseNode(llmClient))

    .addEdge(START, 'extractQuestion')

    .addConditionalEdges('extractQuestion', (state: GraphState) => {
      if (state.error) return END;
      return 'guard';
    })

    .addConditionalEdges('guard', (state: GraphState) => {
      if (state.guardBlocked) return END;
      return 'queryPlanner';
    })

    .addEdge('queryPlanner', 'cypherGenerator')
    .addEdge('cypherGenerator', 'cypherExecutor')

    .addConditionalEdges('cypherExecutor', (state: GraphState) => {
      if (state.needsCorrection && (!state.correctionAttempts || state.correctionAttempts < 1)) {
        return 'cypherCorrection';
      }

      if (state.isMultiStep && state.subQuestions && state.currentStep !== undefined) {
        if (state.currentStep < state.subQuestions.length) {
          return 'cypherGenerator';
        }
      }

      return 'analyticalResponse';
    })

    .addEdge('cypherCorrection', 'cypherExecutor')
    .addEdge('analyticalResponse', END);

  return workflow.compile();
}
