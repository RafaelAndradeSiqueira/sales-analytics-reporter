import { OpenRouterService } from '../services/openrouterService.ts';
import { Neo4jService } from '../services/neo4jService.ts';
import { buildSalesGraph } from './graph.ts';
import { config } from '../config.ts';

export function buildSalesQAGraph() {
  const llmClient = new OpenRouterService();
  const guardClient = new OpenRouterService({
    models: [config.guard.model],
    temperature: config.guard.temperature,
    reasoningEffort: config.guard.reasoningEffort,
  });
  const neo4jService = new Neo4jService();
  return {
    graph: buildSalesGraph(llmClient, neo4jService, guardClient),
    llmClient,
    guardClient,
    neo4jService,
  }
}

export const graph = buildSalesQAGraph();
