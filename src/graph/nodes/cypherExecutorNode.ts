import config from '../../config.ts';
import { Neo4jService } from '../../services/neo4jService.ts';
import type { GraphState } from '../graph.ts';

async function executeQuery(
  query: string,
  neo4jService: Neo4jService
) {
  try {
    const isValid = await neo4jService.validateQuery(query)
    if (!isValid) {
      return {
        results: null,
        error: 'Query validation failed - syntax or structure error'
      }
    }

    const results = await neo4jService.query(query)
    if (!results.length) {
      return {
        results: [],
        error: 'No results found'
      }
    }

    return {
      results,
      error: null
    }

  } catch (error: any) {

    return {
      results: null,
      error: error?.message ?? 'Query execution error'
    }
  }
}

function handleMultiStepProgression(state: GraphState, results: any[]) {
  return {
    dbResults: results,
    subResults: [...state.subResults ?? [], ...results],
    currentStep: (state.currentStep ?? 0) + 1,
    needsCorrection: false,
  }
}


export function createCypherExecutorNode(neo4jService: Neo4jService) {

  return async (state: GraphState): Promise<Partial<GraphState>> => {
    try {

      const { results, error } = await executeQuery(state.query!, neo4jService)
      if (error && results === null) {

        if ((state.correctionAttempts ?? 0) < config.maxCorrectionAttempts) {
          return {
            validationError: error,
            originalQuery: state.originalQuery ?? state.query,
            needsCorrection: true,
          }
        }

        return {
          ...state,
          error: 'Invalid Cypher query - correction failed',
        };
      }


      if (state.isMultiStep && state.subQuestions?.length && state.currentStep !== undefined) {
        return handleMultiStepProgression(state, results!)
      }

      if(!results?.length) {
        return {
          dbResults: [],
          error: 'No results found'
        }
      }

      return {
        ...state,
        dbResults: results,
        needsCorrection: false,
      };
    } catch {
      return {
        ...state,
        error: 'Invalid Cypher query - correction failed',
      };
    }

  }
};
