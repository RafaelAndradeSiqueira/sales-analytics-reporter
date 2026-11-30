import { OpenRouterService } from '../../services/openrouterService.ts';
import { Neo4jService } from '../../services/neo4jService.ts';
import type { GraphState } from '../graph.ts';
import { CypherQuerySchema, getSystemPrompt, getUserPromptTemplate } from '../../prompts/v1/cypherGenerator.ts';
import { SALES_CONTEXT } from '../../prompts/v1/salesContext.ts';

function getCurrentStepSubQuestion(state: GraphState) {
  if ((!state.isMultiStep || !state.subQuestions || state.currentStep === undefined) || (state.currentStep >= state.subQuestions.length)) {
    return null;
  }

  return {
    question: state.subQuestions[state.currentStep],
    stepNumber: state.currentStep + 1,
  };
}

export function createCypherGeneratorNode(
  llmClient: OpenRouterService,
  neo4jService: Neo4jService,
) {

  return async (state: GraphState): Promise<Partial<GraphState>> => {
    try {

      const stepInfo = getCurrentStepSubQuestion(state);
      const targetQuestion = stepInfo ? stepInfo.question : state.question!;
      const schema = await neo4jService.getSchema();

      const systemPrompt = await getSystemPrompt(schema, SALES_CONTEXT);
      const userPrompt = await getUserPromptTemplate(targetQuestion);

      const {data, error} = await llmClient.generateStructured(
          systemPrompt, 
          userPrompt, 
          CypherQuerySchema
      );

      if(error){
        return {
          error: error
        };
      }

      if(state.isMultiStep && state.subQueries?.length ) {
         return{
            query: data?.query,
            subQueries: [...state.subQueries, data?.query ?? ""],
            currentStep: state.currentStep! + 1,
         }
      }

      return {
        ...state, 
        query: data?.query,
      };
    } catch (error: any) {
      return {
        ...state,
        error: `Failed to generate query: ${error.message}`,
      };
    }
  };
}
