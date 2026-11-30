import neo4j from 'neo4j-driver';
import { Neo4jGraph } from '@langchain/community/graphs/neo4j_graph';
import { config } from '../config.ts';

export class Neo4jService {
  private graph: Neo4jGraph | null = null;
  private initializing: Promise<Neo4jGraph> | null = null;

  private async getGraph(): Promise<Neo4jGraph> {
    if (this.graph) {
      return this.graph;
    }

    if (this.initializing) {
      return this.initializing;
    }

    this.initializing = Neo4jGraph.initialize({
      url: config.neo4j.uri,
      username: config.neo4j.username,
      password: config.neo4j.password,
      enhancedSchema: false,
    });

    this.graph = await this.initializing;
    this.initializing = null;
    return this.graph;
  }

  async getSchema(): Promise<string> {
    try {
      const graph = await this.getGraph();
      return await graph.getSchema();
    } catch {
      return '';
    }
  }

  async validateQuery(query: string): Promise<boolean> {
    try {
      const graph = await this.getGraph();
      await graph.query(`EXPLAIN ${query}`, {}, neo4j.routing.READ);
      return true;
    } catch {
      return false;
    }
  }

  async query<T = any>(cypherQuery: string, parameters?: any): Promise<T[]> {
    const graph = await this.getGraph();
    return await graph.query(cypherQuery, parameters, neo4j.routing.READ) as T[];
  }

  async write<T = any>(cypherQuery: string, parameters?: any): Promise<T[]> {
    const graph = await this.getGraph();
    return await graph.query(cypherQuery, parameters, neo4j.routing.WRITE) as T[];
  }

  async clearDatabase(): Promise<void> {
    await this.write('MATCH (n) DETACH DELETE n');
  }

  async close(): Promise<void> {
    try {
      if (this.initializing) {
        await this.initializing;
      }

      if (this.graph) {
        await this.graph.close();
      }
    } finally {
      this.graph = null;
    }
  }
}
